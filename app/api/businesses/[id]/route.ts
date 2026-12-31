import { connection, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { businessImageUrls } from "@/lib/business-images";
import { getPrisma } from "@/lib/prisma";
import { productImageUrls } from "@/lib/product-images";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/businesses/[id] — fiche boutique + catalogue de produits. */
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
  const business = await prisma.business.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true } },
      products: { orderBy: [{ isAvailable: "desc" }, { createdAt: "desc" }] },
    },
  });

  if (!business) {
    return NextResponse.json(
      { error: "Commerce introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const isOwner = business.ownerId === auth.user.id;
  if (!business.isActive && !isOwner) {
    return NextResponse.json(
      { error: "Ce commerce n'est pas disponible pour le moment." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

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
        ownerId: business.ownerId,
        ownerName: business.owner?.name ?? null,
        isActive: business.isActive,
        deliveryBilling: business.deliveryBilling,
        deliveryBaseFee: business.deliveryBaseFee,
        deliveryFeePerKm: business.deliveryFeePerKm,
        ...businessImageUrls(business),
        canChat: Boolean(business.ownerId && business.ownerId !== auth.user.id),
        isOwner,
        products: business.products.map((product) => ({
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
        })),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
