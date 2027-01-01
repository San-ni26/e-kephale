import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { businessImageUrls } from "@/lib/business-images";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  businessChannel,
  CATALOG_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import type { CommerceBusinessSummary } from "@/lib/types";
import {
  businessCreateSchema,
  firstIssueMessage,
  toApiIssues,
} from "@/lib/validation";

type BillingStatus =
  | "PENDING"
  | "ACCEPTED"
  | "AT_BUSINESS"
  | "IN_TRANSIT"
  | "ARRIVED"
  | "DELIVERED";

/** GET /api/commerce/businesses — commerces détenus par l'utilisateur. */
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
  const businesses = await prisma.business.findMany({
    where: { ownerId: auth.user.id },
    orderBy: { createdAt: "asc" },
    include: {
      _count: { select: { products: true, deliverers: true } },
    },
  });

  const ids = businesses.map((business) => business.id);
  const statusCounts = ids.length
    ? await prisma.deliveryOrder.groupBy({
        by: ["businessId", "status"],
        where: { businessId: { in: ids } },
        _count: { _all: true },
      })
    : [];

  const countsByBusiness = new Map<string, { pending: number; active: number }>();
  const activeStatuses: BillingStatus[] = [
    "ACCEPTED",
    "AT_BUSINESS",
    "IN_TRANSIT",
    "ARRIVED",
    "DELIVERED",
  ];
  for (const row of statusCounts) {
    const bucket = countsByBusiness.get(row.businessId) ?? {
      pending: 0,
      active: 0,
    };
    if (row.status === "PENDING") bucket.pending += row._count._all;
    if (activeStatuses.includes(row.status as BillingStatus)) {
      bucket.active += row._count._all;
    }
    countsByBusiness.set(row.businessId, bucket);
  }

  const summaries: CommerceBusinessSummary[] = businesses.map((business) => {
    const counts = countsByBusiness.get(business.id) ?? { pending: 0, active: 0 };
    return {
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
      productCount: business._count.products,
      delivererCount: business._count.deliverers,
      pendingOrderCount: counts.pending,
      activeOrderCount: counts.active,
    };
  });

  return jsonWithEtag(request, { businesses: summaries });
}

/** POST /api/commerce/businesses — crée le commerce (compte commercial) de l'utilisateur. */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `business-create:${auth.user.id}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de créations de commerces. Réessayez plus tard." },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = businessCreateSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const prisma = getPrisma();
  const ownedCount = await prisma.business.count({
    where: { ownerId: auth.user.id },
  });
  if (ownedCount >= 10) {
    return NextResponse.json(
      { error: "Vous avez atteint la limite de 10 commerces par compte." },
      { status: 400 },
    );
  }

  try {
    const business = await prisma.business.create({
      data: {
        ...parsed.data,
        rating: null,
        isActive: true,
        ownerId: auth.user.id,
      },
    });

    await recordAudit({
      userId: auth.user.id,
      action: "business.create",
      entity: "business",
      entityId: business.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      metadata: { name: business.name, category: business.category },
    });

    await publishRealtime(
      [
        CATALOG_CHANNEL,
        businessChannel(business.id),
        userChannel(auth.user.id),
      ],
      "business",
    );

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
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[commerce/businesses] create failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de créer le commerce pour le moment." },
      { status: 500 },
    );
  }
}
