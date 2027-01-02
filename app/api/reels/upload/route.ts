import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { IMAGE_TYPES, detectImageMime } from "@/lib/image-upload";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { CATALOG_CHANNEL, publishRealtime } from "@/lib/realtime";
import {
  deleteS3Object,
  getS3Bucket,
  getS3Client,
} from "@/lib/s3";
import { userProfileImageUrl } from "@/lib/user-images";

const MAX_VIDEO_BYTES = 30 * 1024 * 1024; // 30 MB
const MAX_POSTER_BYTES = 3 * 1024 * 1024; // 3 Mo

const ALLOWED_TYPES: Record<
  string,
  { extension: string; kind: "mp4" | "webm" }
> = {
  "video/mp4": { extension: "mp4", kind: "mp4" },
  "video/quicktime": { extension: "mov", kind: "mp4" },
  "video/webm": { extension: "webm", kind: "webm" },
};

/** Lightweight magic-byte check so renamed files are rejected. */
function matchesSignature(buffer: Buffer, kind: "mp4" | "webm"): boolean {
  if (kind === "webm") {
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    );
  }
  return buffer.length >= 12 && buffer.subarray(4, 8).toString("ascii") === "ftyp";
}

/**
 * POST /api/reels/upload — publishes a reel.
 * Multipart form: `video` (required), `caption`, `location`.
 * The file is streamed through the server into the private S3 bucket.
 * This route is excluded from the proxy matcher so large bodies are not
 * buffered/truncated by Next.js proxy body limiting.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const ipAddress = getClientIp(request.headers);
  const limit = await rateLimit({
    key: `reel-upload:${auth.user.id}`,
    limit: 10,
    windowSeconds: 600,
  });
  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de publications. Réessayez plus tard." },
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

  const video = form.get("video");
  if (!(video instanceof File) || video.size === 0) {
    return NextResponse.json(
      { error: "Sélectionnez une vidéo à publier." },
      { status: 400 },
    );
  }

  if (video.size > MAX_VIDEO_BYTES) {
    return NextResponse.json(
      { error: "La vidéo dépasse la taille maximale autorisée (30 Mo)." },
      { status: 413 },
    );
  }

  const typeInfo = ALLOWED_TYPES[video.type];
  if (!typeInfo) {
    return NextResponse.json(
      { error: "Format vidéo non autorisé (MP4, MOV ou WebM)." },
      { status: 415 },
    );
  }

  const captionRaw = form.get("caption");
  const locationRaw = form.get("location");
  const productIdRaw = form.get("productId");
  const caption =
    typeof captionRaw === "string" ? captionRaw.trim().slice(0, 300) : "";
  const location =
    typeof locationRaw === "string" ? locationRaw.trim().slice(0, 80) : "";
  const requestedProductId =
    typeof productIdRaw === "string" && productIdRaw.trim().length > 0
      ? productIdRaw.trim().slice(0, 64)
      : null;

  const prisma = getPrisma();

  // Un reel ne peut être associé qu'à un produit d'une boutique de l'utilisateur.
  let linkedProduct: {
    id: string;
    name: string;
    price: number;
    business: { id: string; name: string };
  } | null = null;
  if (requestedProductId) {
    linkedProduct = await prisma.product.findFirst({
      where: {
        id: requestedProductId,
        business: { ownerId: auth.user.id },
      },
      select: {
        id: true,
        name: true,
        price: true,
        business: { select: { id: true, name: true } },
      },
    });
    if (!linkedProduct) {
      return NextResponse.json(
        {
          error:
            "Produit introuvable ou vous n'êtes pas propriétaire de la boutique correspondante.",
        },
        { status: 400 },
      );
    }
  }

  const buffer = Buffer.from(await video.arrayBuffer());
  if (!matchesSignature(buffer, typeInfo.kind)) {
    return NextResponse.json(
      { error: "Le contenu du fichier ne correspond pas à une vidéo valide." },
      { status: 415 },
    );
  }

  // Miniature (poster) optionnelle générée côté client au moment de l'upload.
  // Un poster invalide est ignoré pour ne jamais bloquer la publication.
  const posterField = form.get("poster");
  let posterBuffer: Buffer | null = null;
  let posterExtension: string | null = null;
  let posterMimeType: string | null = null;
  if (posterField instanceof File && posterField.size > 0) {
    if (posterField.size <= MAX_POSTER_BYTES) {
      const candidate = Buffer.from(await posterField.arrayBuffer());
      const detected = detectImageMime(candidate);
      if (detected && IMAGE_TYPES[detected]) {
        posterBuffer = candidate;
        posterExtension = IMAGE_TYPES[detected].extension;
        posterMimeType = detected;
      }
    }
  }

  const storageKey = `reels/${auth.user.id}/${crypto.randomUUID()}.${typeInfo.extension}`;
  let posterKey: string | null = posterBuffer
    ? `reels/${auth.user.id}/${crypto.randomUUID()}-poster.${posterExtension}`
    : null;

  try {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: getS3Bucket(),
        Key: storageKey,
        Body: buffer,
        ContentType: video.type,
        ContentLength: buffer.length,
      }),
    );

    if (posterBuffer && posterKey && posterMimeType) {
      try {
        await getS3Client().send(
          new PutObjectCommand({
            Bucket: getS3Bucket(),
            Key: posterKey,
            Body: posterBuffer,
            ContentType: posterMimeType,
            ContentLength: posterBuffer.length,
          }),
        );
      } catch (posterError) {
        // La vidéo reste publiable même si la miniature échoue.
        posterKey = null;
        console.warn(
          "[reels/upload] poster upload failed:",
          (posterError as Error).message,
        );
      }
    }

    let reel;
    try {
      reel = await prisma.reel.create({
        data: {
          userId: auth.user.id,
          caption: caption || null,
          location: location || null,
          storageKey,
          posterKey,
          mimeType: video.type,
          productId: linkedProduct?.id ?? null,
        },
        include: {
          user: { select: { id: true, name: true, profileImageKey: true } },
          product: {
            select: {
              id: true,
              name: true,
              price: true,
              business: { select: { id: true, name: true } },
            },
          },
        },
      });
    } catch (error) {
      await Promise.allSettled([
        deleteS3Object(storageKey),
        ...(posterKey ? [deleteS3Object(posterKey)] : []),
      ]);
      throw error;
    }

    await recordAudit({
      userId: auth.user.id,
      action: "reel.upload",
      entity: "reel",
      entityId: reel.id,
      ipAddress,
      userAgent: request.headers.get("user-agent"),
      metadata: {
        size: buffer.length,
        mimeType: video.type,
        productId: linkedProduct?.id ?? null,
      },
    });

    await publishRealtime(CATALOG_CHANNEL, "reels");

    return NextResponse.json(
      {
        reel: {
          id: reel.id,
          caption: reel.caption,
          location: reel.location,
          videoUrl: `/api/reels/${reel.id}/video`,
          posterUrl: reel.posterKey
            ? `/api/reels/${reel.id}/poster`
            : null,
          mimeType: reel.mimeType,
          createdAt: reel.createdAt,
          author: {
            id: reel.user.id,
            name: reel.user.name ?? "Utilisateur",
            profileImageUrl: userProfileImageUrl(reel.user),
          },
          likeCount: 0,
          commentCount: 0,
          liked: false,
          isOwner: true,
          product: reel.product
            ? {
                id: reel.product.id,
                name: reel.product.name,
                price: reel.product.price,
                business: reel.product.business,
              }
            : null,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[reels/upload] failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de publier la vidéo pour le moment." },
      { status: 500 },
    );
  }
}
