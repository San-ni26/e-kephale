"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  isCacheFresh,
  readCache,
  revalidateCache,
  writeCache,
  type RevalidateResult,
} from "@/lib/client-cache";

type Updater<T> = T | ((current: T) => T);

export interface UseCachedQueryOptions {
  /** Durée pendant laquelle le cache est considéré frais (aucune requête). */
  staleMs?: number;
  enabled?: boolean;
  /** Message utilisé si le serveur est injoignable et qu'aucun cache n'existe. */
  fallbackError?: string;
}

export interface CachedQueryResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  /** Revalide avec ETag sans jamais afficher de chargement. */
  revalidate: () => Promise<RevalidateResult<T> | null>;
  /** Revalide en affichant un chargement uniquement si aucune donnée n'est connue. */
  refresh: () => Promise<RevalidateResult<T> | null>;
  /** Met à jour l'état et le cache après une mutation locale. */
  mutate: (updater: Updater<T>) => void;
}

interface QueryState<T> {
  key: string;
  data: T | null;
  loading: boolean;
  error: string | null;
}

function inputKey(input: RequestInfo | URL | null): string {
  if (input === null) return "";
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/**
 * Requête JSON mise en cache (stale-while-revalidate + ETag).
 *
 * La clé et l'URL peuvent changer (ex. id de conversation) : l'état est alors
 * immédiatement réinitialisé depuis le cache correspondant. Au premier rendu,
 * la dernière donnée connue est affichée sans écran de chargement ; la
 * revalidation est silencieuse et n'échange qu'un `304 Not Modified` si la
 * ressource n'a pas changé.
 */
export function useCachedQuery<T>(
  cacheKey: string,
  input: RequestInfo | URL | null,
  options: UseCachedQueryOptions = {},
): CachedQueryResult<T> {
  const {
    staleMs = 60_000,
    enabled = true,
    fallbackError = "Impossible de charger les données.",
  } = options;
  const effectiveKey = enabled ? cacheKey : "";
  const requestKey = `${effectiveKey}|${inputKey(enabled ? input : null)}`;
  const [state, setState] = useState<QueryState<T>>(() => {
    const cached = enabled ? readCache<T>(cacheKey) : null;
    return {
      key: requestKey,
      data: cached?.data ?? null,
      loading: Boolean(enabled && input && !cached),
      error: null,
    };
  });
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  // Changement de clé (changement d'id, fermeture d'une modale…) : on repart
  // du cache de la nouvelle clé sans passer par un état de chargement si des
  // données sont déjà connues.
  if (state.key !== requestKey) {
    const cached = enabled ? readCache<T>(cacheKey) : null;
    setState({
      key: requestKey,
      data: cached?.data ?? null,
      loading: Boolean(enabled && input && !cached),
      error: null,
    });
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleResult = useCallback(
    (result: RevalidateResult<T>, keyAtRequest: string) => {
      setState((current) => {
        if (current.key !== keyAtRequest) return current;
        if (result.ok) {
          return {
            ...current,
            data: result.data,
            loading: false,
            error: null,
          };
        }
        if (result.cached !== null) {
          return {
            ...current,
            data: result.cached,
            loading: false,
            error: null,
          };
        }
        return {
          ...current,
          loading: false,
          error:
            result.status === 401
              ? null
              : result.status === 0
                ? fallbackError
                : (result.error ?? fallbackError),
        };
      });
    },
    [fallbackError],
  );

  useEffect(() => {
    if (!enabled || !input) return;
    const entry = readCache<T>(cacheKey);
    if (entry && isCacheFresh(entry, staleMs)) return;

    const keyAtRequest = requestKey;
    const seq = ++requestSeqRef.current;
    let cancelled = false;
    void revalidateCache<T>(cacheKey, input).then((result) => {
      if (cancelled || seq !== requestSeqRef.current) return;
      handleResult(result, keyAtRequest);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, input, cacheKey, staleMs, requestKey, handleResult]);

  const run = useCallback(
    async (
      opts: { force: boolean; showSpinner: boolean },
    ): Promise<RevalidateResult<T> | null> => {
      if (!enabled || !input) return null;
      const entry = readCache<T>(cacheKey);
      if (!opts.force && entry && isCacheFresh(entry, staleMs)) {
        return { ok: true, data: entry.data, fromCache: true };
      }
      const keyAtRequest = `${cacheKey}|${inputKey(input)}`;
      const seq = ++requestSeqRef.current;
      if (opts.showSpinner && entry === null) {
        setState((current) =>
          current.key === keyAtRequest ? { ...current, loading: true } : current,
        );
      }
      const result = await revalidateCache<T>(cacheKey, input);
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return result;
      }
      handleResult(result, keyAtRequest);
      return result;
    },
    [enabled, input, cacheKey, staleMs, handleResult],
  );

  const revalidate = useCallback(
    () => run({ force: true, showSpinner: false }),
    [run],
  );

  const refresh = useCallback(
    () => run({ force: true, showSpinner: readCache<T>(cacheKey) === null }),
    [run, cacheKey],
  );

  const mutate = useCallback(
    (updater: Updater<T>) => {
      const entry = readCache<T>(cacheKey);
      const current = entry?.data ?? null;
      let next: T;
      if (typeof updater === "function") {
        if (current === null) return;
        next = (updater as (value: T) => T)(current);
      } else {
        next = updater;
      }
      if (next === current) return;
      writeCache<T>(cacheKey, next, null);
      setState((state) =>
        state.key === requestKey
          ? { ...state, data: next, loading: false }
          : state,
      );
    },
    [cacheKey, requestKey],
  );

  return {
    data: state.data,
    loading: state.loading,
    error: state.error,
    revalidate,
    refresh,
    mutate,
  };
}
