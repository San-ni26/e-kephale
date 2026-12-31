import { connection, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { businessImageUrls } from "@/lib/business-images";
import { getPrisma } from "@/lib/prisma";

/** GET /api/businesses — active shops displayed on the map. */
export async function GET() {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const businesses = await getPrisma().business.findMany({
    where: { isActive: true },
    orderBy: [{ rating: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      category: true,
      description: true,
      address: true,
      city: true,
      phone: true,
      latitude: true,
      longitude: true,
      rating: true,
      ownerId: true,
      isActive: true,
      deliveryBilling: true,
      deliveryBaseFee: true,
      deliveryFeePerKm: true,
      profileImageKey: true,
      coverImageKey: true,
    },
  });

  return NextResponse.json(
    {
      businesses: businesses.map((business) => ({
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
        isActive: business.isActive,
        deliveryBilling: business.deliveryBilling,
        deliveryBaseFee: business.deliveryBaseFee,
        deliveryFeePerKm: business.deliveryFeePerKm,
        ...businessImageUrls(business),
        canChat: Boolean(business.ownerId && business.ownerId !== auth.user.id),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
