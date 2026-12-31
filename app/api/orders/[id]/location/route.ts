import { NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import {
  businessChannel,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import {
  firstIssueMessage,
  orderLocationSchema,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** PATCH /api/orders/[id]/location — partage de position du livreur pendant la livraison. */
export async function PATCH(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = orderLocationSchema.safeParse(json);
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
    select: {
      delivererId: true,
      status: true,
      customerId: true,
      businessId: true,
      business: { select: { ownerId: true } },
    },
  });
  if (!order) {
    return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
  }
  if (order.delivererId !== auth.user.id) {
    return NextResponse.json(
      { error: "Seul le livreur assigné peut partager sa position." },
      { status: 403 },
    );
  }
  if (
    order.status !== "ACCEPTED" &&
    order.status !== "AT_BUSINESS" &&
    order.status !== "IN_TRANSIT" &&
    order.status !== "ARRIVED"
  ) {
    return NextResponse.json(
      {
        error:
          "La position est partagée uniquement pendant la prise en charge et la livraison.",
      },
      { status: 409 },
    );
  }

  const now = new Date();
  await prisma.deliveryOrder.update({
    where: { id },
    data: {
      delivererLatitude: parsed.data.latitude,
      delivererLongitude: parsed.data.longitude,
      delivererLocationAt: now,
    },
  });

  await publishRealtime(
    [
      userChannel(order.customerId),
      businessChannel(order.businessId),
      ...(order.business.ownerId
        ? [userChannel(order.business.ownerId)]
        : []),
    ],
    "location",
  );

  return NextResponse.json(
    { ok: true, updatedAt: now.toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
