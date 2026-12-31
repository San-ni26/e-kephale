import { connection, NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { businessImageUrls } from "@/lib/business-images";
import {
  getDelivererContext,
  orderInclude,
  toDelivererEntry,
  toOrderView,
} from "@/lib/order-view";
import { getPrisma } from "@/lib/prisma";
import { toProductView } from "@/lib/product-images";
import { getClientIp } from "@/lib/rate-limit";
import {
  businessChannel,
  CATALOG_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import {
  businessUpdateSchema,
  firstIssueMessage,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/commerce/businesses/[id] — tableau de bord complet d'un commerce. */
export async function GET(_request: Request, { params }: RouteParams) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await params;
  const prisma = getPrisma();
  const business = await prisma.business.findFirst({
    where: { id, ownerId: auth.user.id },
  });
  if (!business) {
    return NextResponse.json(
      { error: "Commerce introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const [products, deliverers, orders, ctx] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.deliverer.findMany({
      where: { businessId: id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.deliveryOrder.findMany({
      where: { businessId: id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: orderInclude,
    }),
    getDelivererContext(auth.user.id),
  ]);

  return NextResponse.json(
    {
      business: {
        id: business.id,
        name: business.name,
        category: business.category,
        description: business.description,
        address: business.address,
        city: business.city,
        phone: business.phone,
        latitude: business.latitude,
        longitude: business.longitude,
        rating: business.rating,
        isActive: business.isActive,
        deliveryBilling: business.deliveryBilling,
        deliveryBaseFee: business.deliveryBaseFee,
        deliveryFeePerKm: business.deliveryFeePerKm,
        ...businessImageUrls(business),
      },
      products: products.map(toProductView),
      deliverers: deliverers.map(toDelivererEntry),
      orders: orders.map((order) => toOrderView(order, ctx)),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** PATCH /api/commerce/businesses/[id] — met à jour la boutique et sa facturation livraison. */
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

  const parsed = businessUpdateSchema.safeParse(json);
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
  const existing = await prisma.business.findFirst({
    where: { id, ownerId: auth.user.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Commerce introuvable." }, { status: 404 });
  }

  const updated = await prisma.business.update({
    where: { id },
    data: parsed.data,
  });

  await recordAudit({
    userId: auth.user.id,
    action: "business.update",
    entity: "business",
    entityId: id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
  });

  await publishRealtime(
    [CATALOG_CHANNEL, businessChannel(id), userChannel(auth.user.id)],
    "business",
  );

  return NextResponse.json(
    {
      business: {
        id: updated.id,
        name: updated.name,
        category: updated.category,
        description: updated.description,
        address: updated.address,
        city: updated.city,
        phone: updated.phone,
        latitude: updated.latitude,
        longitude: updated.longitude,
        rating: updated.rating,
        isActive: updated.isActive,
        deliveryBilling: updated.deliveryBilling,
        deliveryBaseFee: updated.deliveryBaseFee,
        deliveryFeePerKm: updated.deliveryFeePerKm,
        ...businessImageUrls(updated),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
