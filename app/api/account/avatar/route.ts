import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext, toPublicUser } from "@/lib/auth";
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  detectImageMime,
} from "@/lib/image-upload";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { publishRealtime, userChannel } from "@/lib/realtime";
import { deleteS3Object, getS3Bucket, getS3Client } from "@/lib/s3";

/**
 * POST /api/account/avatar — change la photo de profil de l'utilisateur connecté.
 * Multipart form: `image` (JPEG, PNG ou WebP, 5 Mo max), stockée dans le bucket
 * S3 privé puis servie par `/api/users/[id]/avatar`.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `account-avatar:${auth.user.id}`,
    limit: 30,
    windowSeconds: 600,
  });
  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de modifications de photo de profil. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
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

  const prisma = getPrisma();
  const previousKey = auth.user.profileImageKey;
  const objectKey = `avatars/${auth.user.id}/${crypto.randomUUID()}.${IMAGE_TYPES[mimeType].extension}`;
  const fileName =
    image.name.trim().slice(0, 255) ||
    `avatar.${IMAGE_TYPES[mimeType].extension}`;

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
      prisma.user.update({
        where: { id: auth.user.id },
        data: { profileImageKey: objectKey },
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
        console.error("[account/avatar] old image delete failed:", error.message);
      });
    }

    await recordAudit({
      userId: auth.user.id,
      action: "account.avatar_update",
      entity: "user",
      entityId: auth.user.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      metadata: { key: objectKey, size: buffer.length, mimeType },
    });

    await publishRealtime([userChannel(auth.user.id)], "account");

    return NextResponse.json(
      { user: toPublicUser(updated) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    await deleteS3Object(objectKey).catch(() => undefined);
    console.error("[account/avatar] upload failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible d'enregistrer la photo de profil." },
      { status: 500 },
    );
  }
}

/** DELETE /api/account/avatar — retire la photo de profil. */
export async function DELETE(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const previousKey = auth.user.profileImageKey;
  if (!previousKey) {
    return NextResponse.json(
      { error: "Aucune photo de profil à retirer." },
      { status: 404 },
    );
  }

  const prisma = getPrisma();
  const updated = await prisma.user.update({
    where: { id: auth.user.id },
    data: { profileImageKey: null },
  });

  await prisma.upload
    .deleteMany({ where: { objectKey: previousKey, userId: auth.user.id } })
    .catch(() => undefined);
  await deleteS3Object(previousKey).catch((error: Error) => {
    console.error("[account/avatar] delete failed:", error.message);
  });

  await recordAudit({
    userId: auth.user.id,
    action: "account.avatar_remove",
    entity: "user",
    entityId: auth.user.id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    metadata: { key: previousKey },
  });

  await publishRealtime([userChannel(auth.user.id)], "account");

  return NextResponse.json(
    { user: toPublicUser(updated) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
