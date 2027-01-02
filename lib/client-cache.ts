/**
 * Cache mémoire côté client (stale-while-revalidate).
 *
 * Les routes applicatives sont conservées via React Activity : les effets
 * sont rejoués à chaque retour dans la page. Ce cache de module survit aux
 * navigations et permet d'afficher immédiatement la dernière version connue
 * du fil ou du profil, sans écran de chargement ni nouvelle requête inutile.
 */

export interface CacheEntry<T> {
  data: T;
  updatedAt: number;
  etag: string | null;
}

const store = new Map<string, CacheEntry<unknown>>();
const listeners = new Map<string, Set<() => void>>();
const inFlight = new Map<string, Promise<RevalidateResult<unknown>>>();

function notify(key: string): void {
  const keyListeners = listeners.get(key);
  if (!keyListeners) return;
  for (const listener of Array.from(keyListeners)) {
    try {
      listener();
    } catch (error) {
      console.error("[cache] listener error:", error);
    }
  }
}

/** S'abonne aux écritures d'une clé (partage d'état entre composants). */
export function subscribeCache(key: string, listener: () => void): () => void {
  let keyListeners = listeners.get(key);
  if (!keyListeners) {
    keyListeners = new Set();
    listeners.set(key, keyListeners);
  }
  keyListeners.add(listener);
  return () => {
    const current = listeners.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listeners.delete(key);
  };
}

export function readCache<T>(key: string): CacheEntry<T> | null {
  return (store.get(key) as CacheEntry<T> | undefined) ?? null;
}

export function writeCache<T>(
  key: string,
  data: T,
  etag: string | null = null,
): CacheEntry<T> {
  const entry: CacheEntry<T> = { data, updatedAt: Date.now(), etag };
  store.set(key, entry);
  notify(key);
  return entry;
}

/** Met à jour les données en cache après une mutation locale (like, avatar…). */
export function updateCache<T>(
  key: string,
  updater: (current: T) => T,
): CacheEntry<T> | null {
  const current = readCache<T>(key);
  if (!current) return null;
  // L'ETag n'est plus représentatif : la prochaine revalidation recevra un 200.
  return writeCache(key, updater(current.data), null);
}

export function touchCache(key: string): void {
  const current = store.get(key);
  if (current) current.updatedAt = Date.now();
}

export function isCacheFresh(entry: CacheEntry<unknown>, maxAgeMs: number): boolean {
  return Date.now() - entry.updatedAt < maxAgeMs;
}

export function clearCache(key?: string): void {
  if (key) {
    const existed = store.delete(key);
    for (const requestKey of Array.from(inFlight.keys())) {
      if (requestKey.startsWith(`${key}|`)) inFlight.delete(requestKey);
    }
    if (existed) notify(key);
  } else {
    const keys = Array.from(store.keys());
    store.clear();
    inFlight.clear();
    keys.forEach(notify);
  }
}

export type RevalidateResult<T> =
  | { ok: true; data: T; fromCache: boolean }
  | {
      ok: false;
      status: number;
      error: string | null;
      cached: T | null;
    };

function inputKey(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

async function performRevalidate<T>(
  key: string,
  input: RequestInfo | URL,
  init: RequestInit,
): Promise<RevalidateResult<T>> {
  const current = readCache<T>(key);
  const headers = new Headers(init.headers);
  if (current?.etag) headers.set("If-None-Match", current.etag);

  try {
    const response = await fetch(input, {
      ...init,
      headers,
      cache: "no-store",
    });

    if (response.status === 304 && current) {
      touchCache(key);
      return { ok: true, data: current.data, fromCache: true };
    }

    const payload = (await response.json().catch(() => null)) as
      | (T & { error?: string })
      | null;

    if (!response.ok || !payload) {
      return {
        ok: false,
        status: response.status,
        error: payload?.error ?? null,
        cached: current?.data ?? null,
      };
    }

    writeCache(key, payload, response.headers.get("etag"));
    return { ok: true, data: payload, fromCache: false };
  } catch {
    return {
      ok: false,
      status: 0,
      error: "Impossible de joindre le serveur.",
      cached: current?.data ?? null,
    };
  }
}

/**
 * Revalide une ressource JSON avec `If-None-Match`.
 * En cas de `304`, le cache local est conservé et son horodatage rafraîchi.
 * Les requêtes GET concurrentes pour la même clé/URL sont dédupliquées.
 */
export function revalidateCache<T>(
  key: string,
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<RevalidateResult<T>> {
  const method = (init.method ?? "GET").toUpperCase();
  const dedupeId =
    method === "GET" && init.body === undefined
      ? `${key}|${inputKey(input)}`
      : null;

  if (dedupeId) {
    const existing = inFlight.get(dedupeId);
    if (existing) return existing as Promise<RevalidateResult<T>>;
  }

  const request = performRevalidate<T>(key, input, init);
  if (!dedupeId) return request;

  inFlight.set(dedupeId, request as Promise<RevalidateResult<unknown>>);
  void request.finally(() => {
    if (inFlight.get(dedupeId) === request) inFlight.delete(dedupeId);
  });
  return request;
}
