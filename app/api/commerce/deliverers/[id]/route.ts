import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";
import {
  businessChannel,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** DELETE /api/commerce/deliverers/[id] — retire un livreur d'une boutique. */
export async function DELETE(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const { id } = await params;
  const prisma = getPrisma();
  const deliverer = await prisma.deliverer.findUnique({
    where: { id },
    include: { business: { select: { ownerId: true, name: true } } },
  });
  if (!deliverer || deliverer.business.ownerId !== auth.user.id) {
    return NextResponse.json({ error: "Livreur introuvable." }, { status: 404 });
  }

  await prisma.deliverer.delete({ where: { id } });

  await recordAudit({
    userId: auth.user.id,
    action: "deliverer.delete",
    entity: "deliverer",
    entityId: id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    metadata: {
      businessId: deliverer.businessId,
      matricule: deliverer.matricule,
    },
  });

  await publishRealtime(
    [
      businessChannel(deliverer.businessId),
      userChannel(auth.user.id),
      ...(deliverer.userId ? [userChannel(deliverer.userId)] : []),
    ],
    "deliverers",
  );

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
