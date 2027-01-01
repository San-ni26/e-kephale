import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import type { OrderStatus, Prisma } from "@/lib/generated/prisma/client";
import {
  notifyDeliveryAssigned,
  notifyDeliveryArrived,
  notifyOrderStatus,
} from "@/lib/notifications";
import {
  getDelivererContext,
  orderInclude,
  toOrderView,
} from "@/lib/order-view";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  businessChannel,
  DELIVERY_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import {
  firstIssueMessage,
  orderActionSchema,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const STATUS_CONFLICTS: Record<string, string> = {
  at_business:
    "Signalez d'abord votre arrivée à la boutique depuis une commande acceptée.",
  pickup:
    "Le livreur doit d'abord signaler son arrivée à la boutique avant la remise du colis.",
  arrive: "La livraison n'a pas encore démarré.",
  deliver: "Signalez d'abord votre arrivée chez le client.",
  complete: "La livraison n'a pas encore été confirmée par le livreur.",
  release: "Cette commande ne peut plus être relâchée.",
};

/**
 * POST /api/orders/[id]/status — machine à états de la commande.
 * Actions : accept / at_business / arrive / deliver / release (livreur assigné),
 * pickup (boutique propriétaire, remise du colis au livreur), complete (client),
 * cancel (client ou boutique avant la prise en charge).
 */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `order-status:${auth.user.id}`,
    limit: 180,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop d'actions. Patientez un instant." },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = orderActionSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const { id } = await params;
  const prisma = getPrisma();
  const order = await prisma.deliveryOrder.findUnique({
    where: { id },
    include: orderInclude,
  });
  if (!order) {
    return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
  }

  const ctx = await getDelivererContext(auth.user.id);
  const view = toOrderView(order, ctx);
  const data = parsed.data;
  const now = new Date();

  let updateData: Prisma.DeliveryOrderUncheckedUpdateManyInput | null = null;
  let expectedStatuses: OrderStatus[] = [];

  if (data.action === "accept") {
    if (!ctx.isDeliverer) {
      return NextResponse.json(
        {
          error:
            "Activez votre espace livreur (Paramètres → Livreur) pour prendre des commandes.",
        },
        { status: 403 },
      );
    }
    if (order.status !== "PENDING") {
      return NextResponse.json(
        { error: "Cette commande n'est plus disponible." },
        { status: 409 },
      );
    }
    if (!view.viewer.canAccept) {
      return NextResponse.json(
        {
          error:
            "Cette commande n'est pas disponible pour votre profil livreur (boutique non associée ou commande personnelle).",
        },
        { status: 403 },
      );
    }

    let deliveryFee = order.deliveryFee;
    let total = order.total;
    if (order.deliveryBilling === "MANUAL") {
      if (data.deliveryFee === undefined) {
        return NextResponse.json(
          {
            error:
              "Indiquez le montant de la livraison pour cette commande à facturation manuelle.",
          },
          { status: 400 },
        );
      }
      deliveryFee = data.deliveryFee;
      total = order.subtotal + deliveryFee;
    } else {
      deliveryFee = order.deliveryFee ?? 0;
      total = order.subtotal + deliveryFee;
    }

    updateData = {
      status: "ACCEPTED",
      delivererId: auth.user.id,
      acceptedAt: now,
      deliveryFee,
      total,
    };
    expectedStatuses = ["PENDING"];
  } else if (data.action === "at_business") {
    if (order.delivererId !== auth.user.id) {
      return NextResponse.json(
        { error: "Seul le livreur assigné peut signaler son arrivée à la boutique." },
        { status: 403 },
      );
    }
    if (order.status !== "ACCEPTED") {
      return NextResponse.json(
        { error: STATUS_CONFLICTS.at_business },
        { status: 409 },
      );
    }
    updateData = { status: "AT_BUSINESS", atBusinessAt: now };
    expectedStatuses = ["ACCEPTED"];
  } else if (data.action === "pickup") {
    if (order.business.ownerId !== auth.user.id) {
      return NextResponse.json(
        { error: "Seule la boutique peut confirmer la remise du colis au livreur." },
        { status: 403 },
      );
    }
    if (order.status !== "AT_BUSINESS") {
      return NextResponse.json(
        { error: STATUS_CONFLICTS.pickup },
        { status: 409 },
      );
    }
    updateData = { status: "IN_TRANSIT", inTransitAt: now };
    expectedStatuses = ["AT_BUSINESS"];
  } else if (data.action === "arrive") {
    if (order.delivererId !== auth.user.id) {
      return NextResponse.json(
        { error: "Seul le livreur assigné peut signaler son arrivée." },
        { status: 403 },
      );
    }
    if (order.status !== "IN_TRANSIT") {
      return NextResponse.json(
        { error: STATUS_CONFLICTS.arrive },
        { status: 409 },
      );
    }
    updateData = { status: "ARRIVED", arrivedAt: now };
    expectedStatuses = ["IN_TRANSIT"];
  } else if (data.action === "deliver") {
    if (order.delivererId !== auth.user.id) {
      return NextResponse.json(
        { error: "Seul le livreur assigné peut confirmer la livraison." },
        { status: 403 },
      );
    }
    if (order.status !== "ARRIVED") {
      return NextResponse.json(
        { error: STATUS_CONFLICTS.deliver },
        { status: 409 },
      );
    }
    updateData = { status: "DELIVERED", deliveredAt: now };
    expectedStatuses = ["ARRIVED"];
  } else if (data.action === "complete") {
    if (order.customerId !== auth.user.id) {
      return NextResponse.json(
        {
          error:
            "Seul le client peut confirmer la réception et clôturer la commande.",
        },
        { status: 403 },
      );
    }
    if (order.status !== "DELIVERED") {
      return NextResponse.json(
        { error: STATUS_CONFLICTS.complete },
        { status: 409 },
      );
    }
    updateData = { status: "COMPLETED", completedAt: now };
    expectedStatuses = ["DELIVERED"];
  } else if (data.action === "release") {
    if (order.delivererId !== auth.user.id) {
      return NextResponse.json(
        { error: "Seul le livreur assigné peut relâcher cette commande." },
        { status: 403 },
      );
    }
    if (order.status !== "ACCEPTED" && order.status !== "AT_BUSINESS") {
      return NextResponse.json(
        { error: STATUS_CONFLICTS.release },
        { status: 409 },
      );
    }
    updateData = {
      status: "PENDING",
      delivererId: null,
      acceptedAt: null,
      atBusinessAt: null,
      delivererLatitude: null,
      delivererLongitude: null,
      delivererLocationAt: null,
      ...(order.deliveryBilling === "MANUAL"
        ? { deliveryFee: null, total: order.subtotal }
        : {}),
    };
    expectedStatuses = ["ACCEPTED", "AT_BUSINESS"];
  } else if (data.action === "cancel") {
    if (!view.viewer.isCustomer && !view.viewer.isOwner) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas annuler cette commande." },
        { status: 403 },
      );
    }
    if (order.status !== "PENDING" && order.status !== "ACCEPTED") {
      return NextResponse.json(
        {
          error:
            "Cette commande ne peut plus être annulée à cette étape. Contactez le livreur ou la boutique.",
        },
        { status: 409 },
      );
    }
    updateData = {
      status: "CANCELLED",
      cancelledAt: now,
      cancelReason: data.reason?.trim() ? data.reason.trim() : null,
    };
    expectedStatuses = ["PENDING", "ACCEPTED"];
  }

  if (!updateData) {
    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  }

  const delivererActions = [
    "at_business",
    "arrive",
    "deliver",
    "release",
  ];
  const result = await prisma.deliveryOrder.updateMany({
    where: {
      id,
      status: { in: expectedStatuses },
      ...(data.action === "accept" ? { delivererId: null } : {}),
      ...(data.action === "pickup" ? { delivererId: { not: null } } : {}),
      ...(delivererActions.includes(data.action)
        ? { delivererId: auth.user.id }
        : {}),
    },
    data: updateData,
  });

  if (result.count === 0) {
    return NextResponse.json(
      {
        error:
          "La commande a été modifiée entre-temps. Rechargez-la pour voir son état actuel.",
      },
      { status: 409 },
    );
  }

  const updated = await prisma.deliveryOrder.findUnique({
    where: { id },
    include: orderInclude,
  });
  if (!updated) {
    return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
  }

  await recordAudit({
    userId: auth.user.id,
    action: `order.${data.action}`,
    entity: "delivery_order",
    entityId: id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    metadata: { reference: order.reference },
  });

  // Envoi des notifications selon l'action.
  const statusLabels: Record<string, string> = {
    ACCEPTED: "Acceptée",
    AT_BUSINESS: "Livreur en route vers la boutique",
    IN_TRANSIT: "En livraison",
    ARRIVED: "Livreur arrivé",
    DELIVERED: "Livrée",
    COMPLETED: "Terminée",
    CANCELLED: "Annulée",
  };

  if (data.action === "accept" && updated.delivererId) {
    // Notifier le livreur de l'assignation.
    await notifyDeliveryAssigned({
      delivererId: updated.delivererId,
      orderReference: updated.reference,
      orderId: updated.id,
      businessName: updated.business.name,
    }).catch((error: Error) => {
      console.error("[orders] notification failed:", error.message);
    });
  }

  if (data.action === "arrive") {
    // Notifier le client de l'arrivée du livreur.
    const delivererName = updated.deliverer?.name ?? "Le livreur";
    await notifyDeliveryArrived({
      customerId: updated.customerId,
      orderReference: updated.reference,
      orderId: updated.id,
      delivererName,
    }).catch((error: Error) => {
      console.error("[orders] notification failed:", error.message);
    });
  }

  // Notifier le client des changements de statut (sauf annulation par lui-même).
  const shouldNotifyCustomer =
    data.action !== "cancel" ||
    (data.action === "cancel" && auth.user.id !== updated.customerId);

  if (shouldNotifyCustomer && updated.status !== order.status) {
    await notifyOrderStatus({
      customerId: updated.customerId,
      orderReference: updated.reference,
      orderId: updated.id,
      status: updated.status,
      statusLabel: statusLabels[updated.status] ?? updated.status,
    }).catch((error: Error) => {
      console.error("[orders] notification failed:", error.message);
    });
  }

  await publishRealtime(
    [
      userChannel(updated.customerId),
      userChannel(auth.user.id),
      businessChannel(updated.businessId),
      ...(updated.business.ownerId ? [userChannel(updated.business.ownerId)] : []),
      ...(updated.delivererId ? [userChannel(updated.delivererId)] : []),
      DELIVERY_CHANNEL,
    ],
    "orders",
  );

  return NextResponse.json(
    { order: toOrderView(updated, ctx) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
