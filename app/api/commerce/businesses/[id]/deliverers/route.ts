import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { generateUniqueMatricule } from "@/lib/commerce-codes";
import { toDelivererEntry } from "@/lib/order-view";
import { getPrisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";
import {
  businessChannel,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import {
  delivererCreateSchema,
  firstIssueMessage,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/commerce/businesses/[id]/deliverers — rattache un livreur à la boutique.
 * Un matricule unique de 5 caractères est généré. Si le numéro appartient déjà
 * à un compte e-Kephale actif, le compte devient immédiatement livreur.
 */
export async function POST(request: Request, { params }: RouteParams) {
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

  const parsed = delivererCreateSchema.safeParse(json);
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
  const { name, phone } = parsed.data;
  if (phone === auth.user.phone) {
    return NextResponse.json(
      { error: "Vous ne pouvez pas vous ajouter vous-même comme livreur de votre boutique." },
      { status: 400 },
    );
  }

  const prisma = getPrisma();
  const business = await prisma.business.findFirst({
    where: { id, ownerId: auth.user.id },
    select: { id: true, name: true },
  });
  if (!business) {
    return NextResponse.json({ error: "Commerce introuvable." }, { status: 404 });
  }

  const duplicate = await prisma.deliverer.findFirst({
    where: { businessId: id, phone },
    select: { matricule: true },
  });
  if (duplicate) {
    return NextResponse.json(
      {
        error: `Ce numéro est déjà rattaché à votre boutique (matricule ${duplicate.matricule}).`,
      },
      { status: 409 },
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { phone },
    select: { id: true, isActive: true },
  });
  const linkedUserId =
    existingUser && existingUser.isActive ? existingUser.id : null;

  const matricule = await generateUniqueMatricule();

  const deliverer = await prisma.$transaction(async (tx) => {
    if (linkedUserId) {
      await tx.deliveryProfile.upsert({
        where: { userId: linkedUserId },
        create: { userId: linkedUserId },
        update: { isActive: true },
      });
    }
    return tx.deliverer.create({
      data: {
        businessId: id,
        userId: linkedUserId,
        name,
        phone,
        matricule,
      },
    });
  });

  await recordAudit({
    userId: auth.user.id,
    action: "deliverer.create",
    entity: "deliverer",
    entityId: deliverer.id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    metadata: {
      businessId: id,
      matricule,
      linked: Boolean(linkedUserId),
    },
  });

  await publishRealtime(
    [
      businessChannel(id),
      userChannel(auth.user.id),
      ...(linkedUserId ? [userChannel(linkedUserId)] : []),
    ],
    linkedUserId ? "profile" : "deliverers",
  );

  return NextResponse.json(
    {
      deliverer: toDelivererEntry(deliverer),
      linkedAccount: Boolean(linkedUserId),
      businessName: business.name,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
