import { GetObjectCommand } from "@aws-sdk/client-s3";
import { connection, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { imageContentTypeForKey } from "@/lib/image-upload";
import { getPrisma } from "@/lib/prisma";
import { getS3Bucket, getS3Client } from "@/lib/s3";
import { thumbnailResponse } from "@/lib/server-image-thumbnails";
import { parseThumbnailWidth } from "@/lib/thumbnails";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/messages/[id]/media — sert une pièce jointe de discussion depuis
 * le bucket S3 privé. Réservé aux participants de la conversation.
 * Supporte les requêtes HTTP Range (lecture/seek des vidéos et audios).
 */
export async function GET(request: Request, { params }: RouteParams) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await params;
  const message = await getPrisma().message.findFirst({
    where: {
      id,
      mediaKey: { not: null },
      conversation: { participants: { some: { userId: auth.user.id } } },
    },
    select: { mediaKey: true, posterKey: true, mimeType: true },
  });

  const url = new URL(request.url);
  const wantsPoster = url.searchParams.get("poster") === "1";
  const width = parseThumbnailWidth(url.searchParams.get("w"));
  const objectKey = wantsPoster ? message?.posterKey : message?.mediaKey;
  if (!message || !objectKey) {
    return NextResponse.json(
      { error: "Pièce jointe introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const isImage =
    wantsPoster || Boolean(message.mimeType?.startsWith("image/"));
  const range = wantsPoster ? undefined : request.headers.get("range");
  const rangeMatch = range?.match(/^bytes=(\d*)-(\d*)$/);

  try {
    const result = await getS3Client().send(
      new GetObjectCommand({
        Bucket: getS3Bucket(),
        Key: objectKey,
        Range: rangeMatch ? range ?? undefined : undefined,
      }),
    );

    if (!result.Body) {
      return NextResponse.json(
        { error: "Pièce jointe introuvable." },
        { status: 404 },
      );
    }

    if (width && isImage) {
      const bytes = await result.Body.transformToByteArray();
      return await thumbnailResponse(request, {
        bytes,
        cacheKey: objectKey,
        width,
        immutable: true,
      });
    }

    const contentType = wantsPoster
      ? imageContentTypeForKey(objectKey)
      : result.ContentType ?? message.mimeType ?? "application/octet-stream";
    const headers = new Headers({
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    });
    if (result.ContentLength !== undefined) {
      headers.set("Content-Length", String(result.ContentLength));
    }
    if (result.ContentRange) {
      headers.set("Content-Range", result.ContentRange);
    }

    return new Response(result.Body.transformToWebStream(), {
      status: result.ContentRange ? 206 : 200,
      headers,
    });
  } catch (error) {
    const name =
      typeof error === "object" && error && "name" in error
        ? (error as { name?: string }).name
        : "";
    if (name === "NoSuchKey" || name === "NotFound") {
      return NextResponse.json(
        { error: "Pièce jointe introuvable." },
        { status: 404 },
      );
    }
    console.error("[messages/media] stream failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de lire la pièce jointe." },
      { status: 500 },
    );
  }
}
