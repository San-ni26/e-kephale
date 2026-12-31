import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import {
  MAX_PRODUCT_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  PRODUCT_IMAGE_TYPES,
  detectProductImageMime,
  toProductView,
} from "@/lib/product-images";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  businessChannel,
  CATALOG_CHANNEL,
  publishRealtime,
  userChannel,
} from "@/lib/realtime";
import {
  deleteS3Object,
  getS3Bucket,
  getS3Client,
} from "@/lib/s3";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/products/[id]/images — ajoute un visuel au produit (propriétaire
 * de la boutique uniquement). Multipart form: `image` (JPEG, PNG ou WebP, 5 Mo
 * max, 4 visuels par produit). Le fichier transite par le serveur vers le
 * bucket S3 privé ; l'image est servie ensuite par `/api/products/[id]/images/[index]`.
 */
export async function POST(request: Request, { params }: RouteParams) {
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
      { error: "Trop d'images envoyées. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const { id } = await params;
  const prisma = getPrisma();
  const product = await prisma.product.findFirst({
    where: { id, business: { ownerId: auth.user.id } },
    select: { id: true, businessId: true, imageKeys: true },
  });
  if (!product) {
    return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });
  }
  if (product.imageKeys.length >= MAX_PRODUCT_IMAGES) {
    return NextResponse.json(
      { error: `Ce produit a déjà ${MAX_PRODUCT_IMAGES} images au maximum.` },
      { status: 400 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Formulaire invalide." }, { status: 400 });
  }

  const image = form.get("image");
  if (!(image instanceof File) || image.size === 0) {
    return NextResponse.json(
      { error: "Sélectionnez une image à ajouter." },
      { status: 400 },
    );
  }
  if (image.size > MAX_PRODUCT_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "L'image dépasse la taille maximale autorisée (5 Mo)." },
      { status: 413 },
    );
  }
  if (image.type && !PRODUCT_IMAGE_TYPES[image.type]) {
    return NextResponse.json(
      { error: "Format d'image non autorisé (JPEG, PNG ou WebP)." },
      { status: 415 },
    );
  }

  const buffer = Buffer.from(await image.arrayBuffer());
  const mimeType = detectProductImageMime(buffer);
  if (!mimeType || !PRODUCT_IMAGE_TYPES[mimeType]) {
    return NextResponse.json(
      { error: "Le contenu du fichier ne correspond pas à une image valide." },
      { status: 415 },
    );
  }

  const objectKey = `products/${auth.user.id}/${crypto.randomUUID()}.${PRODUCT_IMAGE_TYPES[mimeType].extension}`;
  const fileName = image.name.trim().slice(0, 255) || `image.${PRODUCT_IMAGE_TYPES[mimeType].extension}`;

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
      prisma.product.update({
        where: { id: product.id },
        data: { imageKeys: { push: objectKey } },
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

    await recordAudit({
      userId: auth.user.id,
      action: "product.image.add",
      entity: "product",
      entityId: product.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      metadata: { key: objectKey, size: buffer.length, mimeType },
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
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    await deleteS3Object(objectKey).catch(() => undefined);
    console.error("[products/images] upload failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible d'enregistrer l'image du produit." },
      { status: 500 },
    );
  }
}
