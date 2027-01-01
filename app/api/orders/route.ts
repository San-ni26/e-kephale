import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { generateUniqueOrderReference } from "@/lib/commerce-codes";
import {
  computeAutomaticDeliveryFee,
  haversineKm,
} from "@/lib/geo";
import { notifyNewOrder } from "@/lib/notifications";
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
  orderCreateSchema,
  toApiIssues,
} from "@/lib/validation";

/** GET /api/orders — commandes passées par l'utilisateur (client). */
export async function GET(request: Request) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const prisma = getPrisma();
  const [orders, ctx] = await Promise.all([
    prisma.deliveryOrder.findMany({
      where: { customerId: auth.user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: orderInclude,
    }),
    getDelivererContext(auth.user.id),
  ]);

  return jsonWithEtag(request, {
    orders: orders.map((order) => toOrderView(order, ctx)),
  });
}

/**
 * POST /api/orders — passer commande (une seule boutique par commande).
 * Les prix, la distance et les frais automatiques sont calculés côté serveur.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `order-create:${auth.user.id}`,
    limit: 30,
    windowSeconds: 600,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de commandes. Réessayez dans quelques minutes." },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = orderCreateSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const { items, deliveryAddress, deliveryCity, deliveryPhone, deliveryNote, latitude, longitude } =
    parsed.data;
  const prisma = getPrisma();

  const products = await prisma.product.findMany({
    where: { id: { in: items.map((item) => item.productId) } },
    include: { business: true },
  });
  const productById = new Map(products.map((product) => [product.id, product]));

  const orderItems: Array<{
    productId: string;
    name: string;
    unitPrice: number;
    quantity: number;
  }> = [];
  let subtotal = 0;
  let businessId: string | null = null;

  for (const item of items) {
    const product = productById.get(item.productId);
    if (!product) {
      return NextResponse.json(
        { error: "Un des produits de votre panier n'existe plus." },
        { status: 400 },
      );
    }
    if (!product.isAvailable) {
      return NextResponse.json(
        { error: `Le produit « ${product.name} » n'est plus disponible.` },
        { status: 400 },
      );
    }
    if (businessId === null) businessId = product.businessId;
    if (product.businessId !== businessId) {
      return NextResponse.json(
        { error: "Une commande ne peut contenir que des produits d'une même boutique." },
        { status: 400 },
      );
    }
    subtotal += product.price * item.quantity;
    orderItems.push({
      productId: product.id,
      name: product.name,
      unitPrice: product.price,
      quantity: item.quantity,
    });
  }

  const business = businessId ? productById.get(items[0]!.productId)!.business : null;
  if (!business) {
    return NextResponse.json(
      { error: "Boutique introuvable pour cette commande." },
      { status: 400 },
    );
  }
  if (!business.isActive) {
    return NextResponse.json(
      { error: "Cette boutique n'accepte pas de commandes pour le moment." },
      { status: 400 },
    );
  }
  if (business.ownerId === auth.user.id) {
    return NextResponse.json(
      { error: "Vous ne pouvez pas commander dans votre propre boutique." },
      { status: 400 },
    );
  }

  const distanceKm = haversineKm(
    { latitude: business.latitude, longitude: business.longitude },
    { latitude, longitude },
  );
  const deliveryFee =
    business.deliveryBilling === "AUTOMATIC"
      ? computeAutomaticDeliveryFee(
          {
            deliveryBaseFee: business.deliveryBaseFee,
            deliveryFeePerKm: business.deliveryFeePerKm,
          },
          distanceKm,
        )
      : null;
  const total = subtotal + (deliveryFee ?? 0);

  try {
    const reference = await generateUniqueOrderReference();
    const created = await prisma.deliveryOrder.create({
      data: {
        reference,
        customerId: auth.user.id,
        businessId: business.id,
        status: "PENDING",
        deliveryBilling: business.deliveryBilling,
        subtotal,
        deliveryFee,
        total,
        deliveryAddress,
        deliveryCity,
        deliveryPhone,
        deliveryNote,
        deliveryLatitude: latitude,
        deliveryLongitude: longitude,
        distanceKm,
        items: { create: orderItems },
      },
      include: orderInclude,
    });

    await recordAudit({
      userId: auth.user.id,
      action: "order.create",
      entity: "delivery_order",
      entityId: created.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      metadata: {
        reference,
        businessId: business.id,
        total,
        deliveryBilling: business.deliveryBilling,
      },
    });

    // Notification au propriétaire de la boutique.
    if (business.ownerId) {
      await notifyNewOrder({
        businessOwnerId: business.ownerId,
        orderReference: reference,
        orderId: created.id,
        customerName: auth.user.name ?? "Client",
        total,
      }).catch((error: Error) => {
        console.error("[orders] notification failed:", error.message);
      });
    }

    await publishRealtime(
      [
        userChannel(auth.user.id),
        businessChannel(business.id),
        ...(business.ownerId ? [userChannel(business.ownerId)] : []),
        DELIVERY_CHANNEL,
      ],
      "orders",
    );

    const ctx = await getDelivererContext(auth.user.id);
    return NextResponse.json(
      { order: toOrderView(created, ctx) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[orders] create failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de passer la commande pour le moment." },
      { status: 500 },
    );
  }
}
