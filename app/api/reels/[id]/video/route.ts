import { GetObjectCommand } from "@aws-sdk/client-s3";
import { connection, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { getS3Bucket, getS3Client } from "@/lib/s3";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/reels/[id]/video — streams a private uploaded video from S3.
 * Supports HTTP Range requests so the <video> element can seek and loop.
 * Seeded reels use static files under /reels/ and never hit this route.
 */
export async function GET(request: Request, { params }: RouteParams) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const { id } = await params;
  const reel = await getPrisma().reel.findUnique({
    where: { id },
    select: { storageKey: true, mimeType: true },
  });

  if (!reel) {
    return NextResponse.json({ error: "Reel introuvable." }, { status: 404 });
  }
  if (!reel.storageKey) {
    return NextResponse.json({ error: "Vidéo introuvable." }, { status: 404 });
  }

  const range = request.headers.get("range");
  const rangeMatch = range?.match(/^bytes=(\d*)-(\d*)$/);

  try {
    const result = await getS3Client().send(
      new GetObjectCommand({
        Bucket: getS3Bucket(),
        Key: reel.storageKey,
        Range: rangeMatch ? range ?? undefined : undefined,
      }),
    );

    if (!result.Body) {
      return NextResponse.json({ error: "Vidéo introuvable." }, { status: 404 });
    }

    const headers = new Headers({
      "Content-Type": result.ContentType ?? reel.mimeType,
      "Accept-Ranges": "bytes",
      // Le fichier d'un reel ne change jamais : cache navigateur long pour
      // éviter de retélécharger la vidéo à chaque lecture ou retour dans le fil.
      "Cache-Control": "private, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    if (result.ETag) {
      headers.set("ETag", result.ETag);
    }
    if (result.ContentLength !== undefined) {
      headers.set("Content-Length", String(result.ContentLength));
    }
    if (result.ContentRange) {
      headers.set("Content-Range", result.ContentRange);
    }

    const stream = result.Body.transformToWebStream();
    return new Response(stream, {
      status: result.ContentRange ? 206 : 200,
      headers,
    });
  } catch (error) {
    const name =
      typeof error === "object" && error && "name" in error
        ? (error as { name?: string }).name
        : "";
    if (name === "NoSuchKey" || name === "NotFound") {
      return NextResponse.json({ error: "Vidéo introuvable." }, { status: 404 });
    }
    console.error("[reels/video] stream failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de lire la vidéo." },
      { status: 500 },
    );
  }
}
