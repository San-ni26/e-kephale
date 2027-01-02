import { GetObjectCommand } from "@aws-sdk/client-s3";
import { connection, NextResponse } from "next/server";

import { imageCacheControl } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { imageContentTypeForKey } from "@/lib/image-upload";
import { getPrisma } from "@/lib/prisma";
import { getS3Bucket, getS3Client } from "@/lib/s3";
import { thumbnailResponse } from "@/lib/server-image-thumbnails";
import { parseThumbnailWidth } from "@/lib/thumbnails";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/users/[id]/avatar — sert la photo de profil privée d'un utilisateur. */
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
  const user = await getPrisma().user.findUnique({
    where: { id },
    select: { profileImageKey: true },
  });

  if (!user?.profileImageKey) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await getS3Client().send(
      new GetObjectCommand({
        Bucket: getS3Bucket(),
        Key: user.profileImageKey,
      }),
    );
    if (!result.Body) {
      return NextResponse.json(
        { error: "Image introuvable." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const width = parseThumbnailWidth(
      new URL(request.url).searchParams.get("w"),
    );
    if (width) {
      const bytes = await result.Body.transformToByteArray();
      return await thumbnailResponse(request, {
        bytes,
        cacheKey: user.profileImageKey,
        width,
      });
    }

    const headers = new Headers({
      "Content-Type": result.ContentType ?? imageContentTypeForKey(user.profileImageKey),
      "Cache-Control": imageCacheControl(request),
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    });
    if (result.ContentLength !== undefined) {
      headers.set("Content-Length", String(result.ContentLength));
    }
    if (result.ETag) {
      headers.set("ETag", result.ETag);
    }

    return new Response(result.Body.transformToWebStream(), {
      status: 200,
      headers,
    });
  } catch (error) {
    const name =
      typeof error === "object" && error && "name" in error
        ? (error as { name?: string }).name
        : "";
    if (name === "NoSuchKey" || name === "NotFound") {
      return NextResponse.json(
        { error: "Image introuvable." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[users/avatar] stream failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de charger l'image." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
