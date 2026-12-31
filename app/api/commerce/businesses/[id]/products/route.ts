import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { toProductView } from "@/lib/product-images";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  businessChannel,
  CATALOG_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import {
  firstIssueMessage,
  productCreateSchema,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** POST /api/commerce/businesses/[id]/products — ajouter un produit à la boutique. */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `product-create:${auth.user.id}`,
    limit: 60,
    windowSeconds: 3600,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de produits créés. Réessayez plus tard." },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = productCreateSchema.safeParse(json);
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
  const business = await prisma.business.findFirst({
    where: { id, ownerId: auth.user.id },
    select: { id: true },
  });
  if (!business) {
    return NextResponse.json({ error: "Commerce introuvable." }, { status: 404 });
  }

  const product = await prisma.product.create({
    data: { ...parsed.data, businessId: id },
  });

  await recordAudit({
    userId: auth.user.id,
    action: "product.create",
    entity: "product",
    entityId: product.id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    metadata: { businessId: id, name: product.name, price: product.price },
  });

  await publishRealtime(
    [CATALOG_CHANNEL, businessChannel(id), userChannel(auth.user.id)],
    "products",
  );

  return NextResponse.json(
    { product: toProductView(product) },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
