"use client";

import {
  clearCache,
  readCache,
  revalidateCache,
  writeCache,
} from "@/lib/client-cache";
import type { AuthUser } from "@/lib/types";

const AUTH_CACHE_KEY = "auth:me";

type AuthPayload = { user: AuthUser };

export type AuthCheck =
  | { status: "authenticated"; user: AuthUser; fromCache: boolean }
  | { status: "unauthenticated" }
  | { status: "unavailable"; user: AuthUser | null };

/** Dernière session connue dans l'onglet (affichage immédiat au démarrage). */
export function readCachedAuthUser(): AuthUser | null {
  return readCache<AuthPayload>(AUTH_CACHE_KEY)?.data.user ?? null;
}

/** Met à jour la session en cache après une mutation locale du compte. */
export function writeCachedAuthUser(user: AuthUser | null): void {
  if (user) {
    writeCache<AuthPayload>(AUTH_CACHE_KEY, { user }, null);
  } else {
    clearCache(AUTH_CACHE_KEY);
  }
}

/**
 * Revalide la session avec `If-None-Match` (`304` sans corps si inchangée).
 * Une réponse `401` efface le cache ; une erreur réseau conserve la dernière
 * session connue pour laisser l'application fonctionner hors ligne.
 */
export async function checkAuth(): Promise<AuthCheck> {
  const result = await revalidateCache<AuthPayload>(
    AUTH_CACHE_KEY,
    "/api/auth/me",
  );

  if (result.ok) {
    return {
      status: "authenticated",
      user: result.data.user,
      fromCache: result.fromCache,
    };
  }

  if (result.status === 401 || result.status === 403) {
    clearCache(AUTH_CACHE_KEY);
    return { status: "unauthenticated" };
  }

  return {
    status: "unavailable",
    user: result.cached?.user ?? null,
  };
}
