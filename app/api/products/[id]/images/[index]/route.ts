import { GetObjectCommand } from "@aws-sdk/client-s3";
import { connection, NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { imageCacheControl } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import {
  imageContentTypeForKey,
  toProductView,
} from "@/lib/product-images";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  businessChannel,
  CATALOG_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import { deleteS3Object, getS3Bucket, getS3Client } from "@/lib/s3";
import { thumbnailResponse } from "@/lib/server-image-thumbnails";
import { parseThumbnailWidth } from "@/lib/thumbnails";

interface RouteParams {
  params: Promise<{ id: string; index: string }>;
}

/** GET /api/products/[id]/images/[index] — sert un visuel privé du produit. */
export async function GET(request: Request, { params }: RouteParams) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id, index: indexParam } = await params;
  if (!/^\d+$/.test(indexParam)) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const index = Number(indexParam);

  const product = await getPrisma().product.findUnique({
    where: { id },
    select: {
      imageKeys: true,
      business: { select: { ownerId: true, isActive: true } },
    },
  });
  if (!product || !product.imageKeys[index]) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const isOwner = product.business.ownerId === auth.user.id;
  if (!product.business.isActive && !isOwner) {
    return NextResponse.json(
      { error: "Image introuvable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const key = product.imageKeys[index];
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
    console.error("[products/images] stream failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de charger l'image." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

/** DELETE /api/products/[id]/images/[index] — retire un visuel du produit. */
export async function DELETE(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `product-image-upload:${auth.user.id}`,
    limit: 60,
    windowSeconds: 600,
  });
  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de modifications. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const { id, index: indexParam } = await params;
  if (!/^\d+$/.test(indexParam)) {
    return NextResponse.json({ error: "Image introuvable." }, { status: 404 });
  }
  const index = Number(indexParam);

  const prisma = getPrisma();
  const product = await prisma.product.findFirst({
    where: { id, business: { ownerId: auth.user.id } },
    select: { id: true, businessId: true, imageKeys: true },
  });
  if (!product) {
    return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });
  }
  const key = product.imageKeys[index];
  if (!key) {
    return NextResponse.json({ error: "Image introuvable." }, { status: 404 });
  }

  const updated = await prisma.product.update({
    where: { id: product.id },
    data: {
      imageKeys: product.imageKeys.filter((_, position) => position !== index),
    },
  });

  await prisma.upload
    .deleteMany({ where: { objectKey: key, userId: auth.user.id } })
    .catch(() => undefined);
  await deleteS3Object(key).catch((error: Error) => {
    console.error("[products/images] delete failed:", error.message);
  });

  await recordAudit({
    userId: auth.user.id,
    action: "product.image.remove",
    entity: "product",
    entityId: product.id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    metadata: { key },
  });

  await publishRealtime(
    [
      CATALOG_CHANNEL,
      businessChannel(product.businessId),
      userChannel(auth.user.id),
    ],
    "products",
  );

  return NextResponse.json(
    { product: toProductView(updated) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
