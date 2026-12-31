/** Limites et utilitaires de la photo de profil utilisateur. */

import { MAX_IMAGE_BYTES } from "./image-upload";

export const MAX_AVATAR_IMAGE_BYTES = MAX_IMAGE_BYTES;

/** URL versionnée de la photo de profil (la clé sert de jeton de cache). */
export function userAvatarUrl(userId: string, key: string): string {
  const version = key.replace(/[^a-zA-Z0-9]/g, "").slice(-10);
  return `/api/users/${userId}/avatar?v=${version}`;
}

export function userProfileImageUrl(user: {
  id: string;
  profileImageKey?: string | null;
}): string | null {
  return user.profileImageKey
    ? userAvatarUrl(user.id, user.profileImageKey)
    : null;
}
