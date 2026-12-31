/** Limites et utilitaires des visuels de boutique (profil et bannière). */

import { MAX_IMAGE_BYTES } from "./image-upload";

export const MAX_BUSINESS_IMAGE_BYTES = MAX_IMAGE_BYTES;

export const BUSINESS_IMAGE_KINDS = ["profile", "cover"] as const;
export type BusinessImageKind = (typeof BUSINESS_IMAGE_KINDS)[number];

export function isBusinessImageKind(
  value: string,
): value is BusinessImageKind {
  return (BUSINESS_IMAGE_KINDS as readonly string[]).includes(value);
}

/** URL versionnée d'un visuel de boutique (la clé sert de jeton de cache). */
export function businessImageUrl(
  businessId: string,
  kind: BusinessImageKind,
  key: string,
): string {
  const version = key.replace(/[^a-zA-Z0-9]/g, "").slice(-10);
  return `/api/businesses/${businessId}/images/${kind}?v=${version}`;
}

export function businessImageUrls(business: {
  id: string;
  profileImageKey?: string | null;
  coverImageKey?: string | null;
}): { profileImageUrl: string | null; coverImageUrl: string | null } {
  return {
    profileImageUrl: business.profileImageKey
      ? businessImageUrl(business.id, "profile", business.profileImageKey)
      : null,
    coverImageUrl: business.coverImageKey
      ? businessImageUrl(business.id, "cover", business.coverImageKey)
      : null,
  };
}

export function businessImageKeyForKind(
  business: {
    profileImageKey: string | null;
    coverImageKey: string | null;
  },
  kind: BusinessImageKind,
): string | null {
  return kind === "profile" ? business.profileImageKey : business.coverImageKey;
}
