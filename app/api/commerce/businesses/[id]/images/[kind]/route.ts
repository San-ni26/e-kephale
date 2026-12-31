import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import {
  businessImageKeyForKind,
  businessImageUrls,
  isBusinessImageKind,
} from "@/lib/business-images";
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  detectImageMime,
} from "@/lib/image-upload";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  businessChannel,
  CATALOG_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import { deleteS3Object, getS3Bucket, getS3Client } from "@/lib/s3";

interface RouteParams {
  params: Promise<{ id: string; kind: string }>;
}

/**
 * POST /api/commerce/businesses/[id]/images/[kind] — change la photo de profil
 * (`profile`) ou la bannière (`cover`) de la boutique (propriétaire uniquement).
 * Multipart form: `image` (JPEG, PNG ou WebP, 5 Mo max), stockée dans le bucket
 * S3 privé puis servie par `/api/businesses/[id]/images/[kind]`.
 */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `business-image-manage:${auth.user.id}`,
    limit: 60,
    windowSeconds: 600,
  });
  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de modifications d'images. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const { id, kind } = await params;
  if (!isBusinessImageKind(kind)) {
    return NextResponse.json(
      { error: "Type d'image invalide." },
      { status: 404 },
    );
  }

  const prisma = getPrisma();
  const business = await prisma.business.findFirst({
    where: { id, ownerId: auth.user.id },
    select: { id: true, profileImageKey: true, coverImageKey: true },
  });
  if (!business) {
    return NextResponse.json(
      { error: "Commerce introuvable." },
      { status: 404 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Formulaire invalide." },
      { status: 400 },
    );
  }

  const image = form.get("image");
  if (!(image instanceof File) || image.size === 0) {
    return NextResponse.json(
      { error: "Sélectionnez une image à envoyer." },
      { status: 400 },
    );
  }
  if (image.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "L'image dépasse la taille maximale autorisée (5 Mo)." },
      { status: 413 },
    );
  }
  if (image.type && !IMAGE_TYPES[image.type]) {
    return NextResponse.json(
      { error: "Format d'image non autorisé (JPEG, PNG ou WebP)." },
      { status: 415 },
    );
  }

  const buffer = Buffer.from(await image.arrayBuffer());
  const mimeType = detectImageMime(buffer);
  if (!mimeType || !IMAGE_TYPES[mimeType]) {
    return NextResponse.json(
      { error: "Le contenu du fichier ne correspond pas à une image valide." },
      { status: 415 },
    );
  }

  const previousKey = businessImageKeyForKind(business, kind);
  const objectKey = `businesses/${business.id}/${kind}/${crypto.randomUUID()}.${IMAGE_TYPES[mimeType].extension}`;
  const fileName =
    image.name.trim().slice(0, 255) ||
    `${kind}.${IMAGE_TYPES[mimeType].extension}`;
  const imageData =
    kind === "profile"
      ? { profileImageKey: objectKey }
      : { coverImageKey: objectKey };

  try {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: getS3Bucket(),
        Key: objectKey,
        Body: buffer,
        ContentType: mimeType,
        ContentLength: buffer.length,
      }),
    );

    const [updated] = await prisma.$transaction([
      prisma.business.update({
        where: { id: business.id },
        data: imageData,
      }),
      prisma.upload.create({
        data: {
          userId: auth.user.id,
          bucket: getS3Bucket(),
          objectKey,
          fileName,
          mimeType,
          size: buffer.length,
        },
      }),
    ]);

    if (previousKey && previousKey !== objectKey) {
      await prisma.upload
        .deleteMany({
          where: { objectKey: previousKey, userId: auth.user.id },
        })
        .catch(() => undefined);
      await deleteS3Object(previousKey).catch((error: Error) => {
        console.error("[business/images] old image delete failed:", error.message);
      });
    }

    await recordAudit({
      userId: auth.user.id,
      action: "business.image.update",
      entity: "business",
      entityId: business.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      metadata: { kind, key: objectKey, size: buffer.length, mimeType },
    });

    await publishRealtime(
      [CATALOG_CHANNEL, businessChannel(business.id), userChannel(auth.user.id)],
      "business",
    );

    return NextResponse.json(
      { images: businessImageUrls(updated) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    await deleteS3Object(objectKey).catch(() => undefined);
    console.error("[business/images] upload failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible d'enregistrer l'image de la boutique." },
      { status: 500 },
    );
  }
}

/** DELETE /api/commerce/businesses/[id]/images/[kind] — retire le visuel de boutique. */
export async function DELETE(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `business-image-manage:${auth.user.id}`,
    limit: 60,
    windowSeconds: 600,
  });
  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de modifications d'images. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const { id, kind } = await params;
  if (!isBusinessImageKind(kind)) {
    return NextResponse.json(
      { error: "Type d'image invalide." },
      { status: 404 },
    );
  }

  const prisma = getPrisma();
  const business = await prisma.business.findFirst({
    where: { id, ownerId: auth.user.id },
    select: { id: true, profileImageKey: true, coverImageKey: true },
  });
  if (!business) {
    return NextResponse.json(
      { error: "Commerce introuvable." },
      { status: 404 },
    );
  }

  const previousKey = businessImageKeyForKind(business, kind);
  if (!previousKey) {
    return NextResponse.json(
      { error: "Aucune image à retirer." },
      { status: 404 },
    );
  }

  const imageData =
    kind === "profile"
      ? { profileImageKey: null }
      : { coverImageKey: null };
  const updated = await prisma.business.update({
    where: { id: business.id },
    data: imageData,
  });

  await prisma.upload
    .deleteMany({ where: { objectKey: previousKey, userId: auth.user.id } })
    .catch(() => undefined);
  await deleteS3Object(previousKey).catch((error: Error) => {
    console.error("[business/images] delete failed:", error.message);
  });

  await recordAudit({
    userId: auth.user.id,
    action: "business.image.remove",
    entity: "business",
    entityId: business.id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    metadata: { kind, key: previousKey },
  });

  await publishRealtime(
    [CATALOG_CHANNEL, businessChannel(business.id), userChannel(auth.user.id)],
    "business",
  );

  return NextResponse.json(
    { images: businessImageUrls(updated) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
