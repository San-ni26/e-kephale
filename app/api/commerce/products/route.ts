import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { toProductView } from "@/lib/product-images";

/** GET /api/commerce/products — produits de toutes les boutiques de l'utilisateur. */
export async function GET(request: Request) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const products = await getPrisma().product.findMany({
    where: { business: { ownerId: auth.user.id } },
    orderBy: [{ business: { name: "asc" } }, { createdAt: "desc" }],
    include: { business: { select: { id: true, name: true } } },
  });

  return jsonWithEtag(request, {
    products: products.map((product) => ({
      ...toProductView(product),
      business: product.business,
    })),
  });
}
