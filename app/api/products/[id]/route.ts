import { connection, NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { productImageUrls, toProductView } from "@/lib/product-images";
import { getClientIp } from "@/lib/rate-limit";
import {
  businessChannel,
  CATALOG_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import { deleteS3Object } from "@/lib/s3";
import {
  firstIssueMessage,
  productUpdateSchema,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/products/[id] — fiche produit pour la page de commande. */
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
  const product = await getPrisma().product.findUnique({
    where: { id },
    include: { business: true },
  });
  if (!product) {
    return NextResponse.json(
      { error: "Produit introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const business = product.business;
  const isOwner = business.ownerId === auth.user.id;
  if (!business.isActive && !isOwner) {
    return NextResponse.json(
      { error: "Ce produit n'est plus disponible." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      product: {
        id: product.id,
        businessId: product.businessId,
        name: product.name,
        description: product.description,
        category: product.category,
        price: product.price,
        isAvailable: product.isAvailable,
        imageUrls: productImageUrls(product),
        createdAt: product.createdAt.toISOString(),
        updatedAt: product.updatedAt.toISOString(),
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
          ownerId: business.ownerId,
          canChat: Boolean(business.ownerId && business.ownerId !== auth.user.id),
          isActive: business.isActive,
          deliveryBilling: business.deliveryBilling,
          deliveryBaseFee: business.deliveryBaseFee,
          deliveryFeePerKm: business.deliveryFeePerKm,
        },
      },
      isOwner,
      canOrder:
        product.isAvailable && business.isActive && !isOwner,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** PATCH /api/products/[id] — modifier un produit (propriétaire de la boutique). */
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

  const parsed = productUpdateSchema.safeParse(json);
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
  const existing = await prisma.product.findUnique({
    where: { id },
    include: { business: { select: { ownerId: true } } },
  });
  if (!existing || existing.business.ownerId !== auth.user.id) {
    return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });
  }

  const data = parsed.data;
  const updated = await prisma.product.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined
        ? { description: data.description?.trim() ? data.description.trim() : null }
        : {}),
      ...(data.category !== undefined
        ? { category: data.category?.trim() ? data.category.trim() : null }
        : {}),
      ...(data.price !== undefined ? { price: data.price } : {}),
      ...(data.isAvailable !== undefined ? { isAvailable: data.isAvailable } : {}),
    },
  });

  await recordAudit({
    userId: auth.user.id,
    action: "product.update",
    entity: "product",
    entityId: id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
  });

  await publishRealtime(
    [CATALOG_CHANNEL, businessChannel(existing.businessId), userChannel(auth.user.id)],
    "products",
  );

  return NextResponse.json(
    { product: toProductView(updated) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** DELETE /api/products/[id] — supprimer un produit (les commandes gardent l'instantané). */
export async function DELETE(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const { id } = await params;
  const prisma = getPrisma();
  const existing = await prisma.product.findUnique({
    where: { id },
    include: { business: { select: { ownerId: true } } },
  });
  if (!existing || existing.business.ownerId !== auth.user.id) {
    return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });
  }

  await prisma.product.delete({ where: { id } });
  if (existing.imageKeys.length > 0) {
    await prisma.upload
      .deleteMany({
        where: { userId: auth.user.id, objectKey: { in: existing.imageKeys } },
      })
      .catch(() => undefined);
  }
  for (const key of existing.imageKeys) {
    await deleteS3Object(key).catch((error: Error) => {
      console.error("[products] image delete failed:", error.message);
    });
  }

  await recordAudit({
    userId: auth.user.id,
    action: "product.delete",
    entity: "product",
    entityId: id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
  });

  await publishRealtime(
    [CATALOG_CHANNEL, businessChannel(existing.businessId), userChannel(auth.user.id)],
    "products",
  );

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
