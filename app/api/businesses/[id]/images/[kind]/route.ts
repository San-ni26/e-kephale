import { GetObjectCommand } from "@aws-sdk/client-s3";
import { connection, NextResponse } from "next/server";

import { imageCacheControl } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import {
  businessImageKeyForKind,
  isBusinessImageKind,
} from "@/lib/business-images";
import { imageContentTypeForKey } from "@/lib/image-upload";
import { getPrisma } from "@/lib/prisma";
import { getS3Bucket, getS3Client } from "@/lib/s3";
import { thumbnailResponse } from "@/lib/server-image-thumbnails";
import { parseThumbnailWidth } from "@/lib/thumbnails";

interface RouteParams {
  params: Promise<{ id: string; kind: string }>;
}

/** GET /api/businesses/[id]/images/[kind] — sert la photo de profil ou la bannière privée d'une boutique. */
export async function GET(request: Request, { params }: RouteParams) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id, kind } = await params;
  if (!isBusinessImageKind(kind)) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const business = await getPrisma().business.findUnique({
    where: { id },
    select: {
      ownerId: true,
      isActive: true,
      profileImageKey: true,
      coverImageKey: true,
    },
  });
  if (!business) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const isOwner = business.ownerId === auth.user.id;
  if (!business.isActive && !isOwner) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const key = businessImageKeyForKind(business, kind);
  if (!key) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await getS3Client().send(
      new GetObjectCommand({ Bucket: getS3Bucket(), Key: key }),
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
        cacheKey: key,
        width,
      });
    }

    const headers = new Headers({
      "Content-Type": result.ContentType ?? imageContentTypeForKey(key),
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
    console.error("[business/images] stream failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de charger l'image." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
