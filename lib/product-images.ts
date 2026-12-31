/** Limites et utilitaires serveur pour les visuels des produits. */

import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  detectImageMime,
  imageContentTypeForKey,
  type ImageKind,
} from "./image-upload";

export const MAX_PRODUCT_IMAGES = 4;
export const MAX_PRODUCT_IMAGE_BYTES = MAX_IMAGE_BYTES; // 5 Mo

export type ProductImageKind = ImageKind;

export const PRODUCT_IMAGE_TYPES: Record<
  string,
  { extension: ImageKind; mimeType: string }
> = IMAGE_TYPES;

export function detectProductImageMime(buffer: Buffer): string | null {
  return detectImageMime(buffer);
}

export { imageContentTypeForKey };

/** URL versionnée d'un visuel produit (la clé sert de jeton de cache). */
export function productImageUrl(
  productId: string,
  key: string,
  index: number,
): string {
  const version = key.replace(/[^a-zA-Z0-9]/g, "").slice(-10);
  return `/api/products/${productId}/images/${index}?v=${version}`;
}

export function productImageUrls(product: {
  id: string;
  imageKeys: string[];
}): string[] {
  return product.imageKeys.map((key, index) =>
    productImageUrl(product.id, key, index),
  );
}

/** Vue produit renvoyée par les API (inclut les URLs des visuels). */
export function toProductView<
  T extends {
    id: string;
    businessId: string;
    name: string;
    description: string | null;
    category: string | null;
    price: number;
    isAvailable: boolean;
    imageKeys: string[];
    createdAt: Date;
    updatedAt: Date;
  },
>(product: T) {
  return {
    id: product.id,
    businessId: product.businessId,
    name: product.name,
    description: product.description,
    category: product.category,
    price: product.price,
    isAvailable: product.isAvailable,
    imageUrls: productImageUrls(product),
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}
