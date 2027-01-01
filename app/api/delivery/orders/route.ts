import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import {
  getDelivererContext,
  getDeliveryProfileView,
  orderInclude,
  toOrderView,
} from "@/lib/order-view";
import { getPrisma } from "@/lib/prisma";

/**
 * GET /api/delivery/orders — commandes visibles par le livreur connecté.
 *  - `available` : commandes en attente qu'il peut prendre.
 *    Un livreur rattaché à des boutiques ne voit que leurs commandes ; un livreur
 *    sans boutique associée voit toutes les commandes en attente de la plateforme.
 *  - `mine` : commandes qui lui sont assignées (en cours et historique).
 */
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
  const profile = await prisma.deliveryProfile.findUnique({
    where: { userId: auth.user.id },
    select: { isActive: true },
  });
  if (!profile?.isActive) {
    return NextResponse.json(
      {
        error: "Activez votre espace livreur pour voir les commandes.",
        code: "NOT_DELIVERER",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const ctx = await getDelivererContext(auth.user.id);
  const businessIds = ctx.businessIds ?? [];

  const [available, mine, delivererView] = await Promise.all([
    prisma.deliveryOrder.findMany({
      where: {
        status: "PENDING",
        customerId: { not: auth.user.id },
        ...(businessIds.length > 0
          ? { businessId: { in: businessIds } }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: orderInclude,
    }),
    prisma.deliveryOrder.findMany({
      where: { delivererId: auth.user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: orderInclude,
    }),
    getDeliveryProfileView(auth.user.id),
  ]);

  return jsonWithEtag(request, {
    deliverer: delivererView,
    available: available.map((order) => toOrderView(order, ctx)),
    mine: mine.map((order) => toOrderView(order, ctx)),
  });
}
