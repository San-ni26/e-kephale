import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { getDeliveryProfileView } from "@/lib/order-view";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  businessChannel,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import {
  deliveryRegisterSchema,
  firstIssueMessage,
  toApiIssues,
} from "@/lib/validation";

/** GET /api/delivery/profile — profil livreur de l'utilisateur (ou null). */
export async function GET(request: Request) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const deliverer = await getDeliveryProfileView(auth.user.id);
  return jsonWithEtag(request, { deliverer });
}

/**
 * POST /api/delivery/profile — activer l'espace livreur.
 *  - `{ mode: "independent" }` : livreur sans boutique (voit toutes les commandes en attente).
 *  - `{ mode: "matricule", matricule: "ABCDE" }` : rejoint la boutique propriétaire du matricule.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `delivery-register:${auth.user.id}`,
    limit: 30,
    windowSeconds: 3600,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = deliveryRegisterSchema.safeParse(json);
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
  const ipAddress = getClientIp(request.headers);
  const userAgent = request.headers.get("user-agent");

  if (parsed.data.mode === "independent") {
    const vehicle = parsed.data.vehicle ?? null;
    await prisma.deliveryProfile.upsert({
      where: { userId: auth.user.id },
      create: { userId: auth.user.id, vehicle },
      update: { isActive: true, ...(vehicle ? { vehicle } : {}) },
    });

    await recordAudit({
      userId: auth.user.id,
      action: "delivery.register",
      entity: "delivery_profile",
      entityId: auth.user.id,
      ipAddress,
      userAgent,
      metadata: { mode: "independent" },
    });

    await publishRealtime(userChannel(auth.user.id), "profile");

    return NextResponse.json(
      {
        deliverer: await getDeliveryProfileView(auth.user.id),
        message: "Votre espace livreur est actif.",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { matricule, vehicle } = parsed.data;
  const invite = await prisma.deliverer.findUnique({
    where: { matricule },
    include: {
      business: { select: { id: true, name: true, ownerId: true } },
    },
  });

  if (!invite) {
    return NextResponse.json(
      {
        error:
          "Matricule introuvable. Vérifiez le code à 5 caractères fourni par la boutique.",
      },
      { status: 404 },
    );
  }
  if (invite.business.ownerId === auth.user.id) {
    return NextResponse.json(
      {
        error:
          "Ce matricule appartient à votre propre boutique. Ajoutez plutôt un autre livreur.",
      },
      { status: 400 },
    );
  }
  if (invite.userId && invite.userId !== auth.user.id) {
    return NextResponse.json(
      { error: "Ce matricule est déjà utilisé par un autre compte." },
      { status: 409 },
    );
  }

  await prisma.$transaction(async (tx) => {
    if (invite.userId !== auth.user.id) {
      await tx.deliverer.update({
        where: { id: invite.id },
        data: { userId: auth.user.id },
      });
    }
    await tx.deliveryProfile.upsert({
      where: { userId: auth.user.id },
      create: { userId: auth.user.id, vehicle: vehicle ?? null },
      update: { isActive: true, ...(vehicle ? { vehicle } : {}) },
    });
  });

  await recordAudit({
    userId: auth.user.id,
    action: "delivery.join",
    entity: "deliverer",
    entityId: invite.id,
    ipAddress,
    userAgent,
    metadata: {
      businessId: invite.businessId,
      matricule: invite.matricule,
    },
  });

  await publishRealtime(
    [userChannel(auth.user.id), businessChannel(invite.businessId)],
    "profile",
  );

  return NextResponse.json(
    {
      deliverer: await getDeliveryProfileView(auth.user.id),
      linkedBusiness: {
        id: invite.business.id,
        name: invite.business.name,
        matricule: invite.matricule,
      },
      message: `Vous êtes maintenant livreur pour ${invite.business.name}.`,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
