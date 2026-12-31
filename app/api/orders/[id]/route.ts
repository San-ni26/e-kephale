import { connection, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import {
  getDelivererContext,
  orderInclude,
  toOrderView,
} from "@/lib/order-view";
import { getPrisma } from "@/lib/prisma";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/orders/[id] — détail d'une commande pour le client, la boutique ou le livreur. */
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
  const [order, ctx] = await Promise.all([
    prisma.deliveryOrder.findUnique({
      where: { id },
      include: orderInclude,
    }),
    getDelivererContext(auth.user.id),
  ]);

  if (!order) {
    return NextResponse.json(
      { error: "Commande introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const view = toOrderView(order, ctx);
  const visible =
    view.viewer.isCustomer ||
    view.viewer.isOwner ||
    view.viewer.isDeliverer ||
    view.viewer.canAccept;

  if (!visible) {
    return NextResponse.json(
      { error: "Commande introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { order: view },
    { headers: { "Cache-Control": "no-store" } },
  );
}
