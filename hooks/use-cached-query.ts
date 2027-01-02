"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useRealtime } from "@/hooks/use-realtime";
import {
  isCacheFresh,
  readCache,
  revalidateCache,
  subscribeCache,
  writeCache,
  type RevalidateResult,
} from "@/lib/client-cache";
import {
  hasRealtimeEventSince,
  isRealtimeConnected,
  type RealtimeEvent,
  type RealtimeMatcher,
} from "@/lib/realtime-client";

type Updater<T> = T | ((current: T) => T);

export interface UseCachedQueryOptions {
  /** Durée pendant laquelle le cache est considéré frais (aucune requête). */
  staleMs?: number;
  enabled?: boolean;
  /** Message utilisé si le serveur est injoignable et qu'aucun cache n'existe. */
  fallbackError?: string;
  /**
   * Types d'événements temps réel qui invalident cette requête.
   * Quand le flux est connecté, un retour sur la page ne déclenche aucune
   * requête si aucun événement correspondant n'a eu lieu depuis le cache.
   */
  realtimeTypes?: RealtimeMatcher;
  /**
   * Repli par polling : ne s'exécute que si le flux temps réel n'est pas
   * connecté et que l'onglet est visible.
   */
  pollMs?: number;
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

function matcherFromKey(realtimeKey: string): RealtimeMatcher | null {
  if (realtimeKey === "") return null;
  if (realtimeKey === "*") return "*";
  return realtimeKey.split(",").filter(Boolean);
}

/**
 * Requête JSON mise en cache (stale-while-revalidate + ETag + temps réel).
 *
 * La clé et l'URL peuvent changer (ex. id de conversation) : l'état est alors
 * immédiatement réinitialisé depuis le cache correspondant. Au premier rendu,
 * la dernière donnée connue est affichée sans écran de chargement.
 *
 * Avec `realtimeTypes`, la requête est revalidée à chaque signal correspondant
 * reçu sur le flux partagé (et après une reconnexion). Au retour sur la page,
 * si le flux est connecté et qu'aucun événement n'a eu lieu depuis la dernière
 * mise à jour, aucune requête réseau n'est envoyée.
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
    realtimeTypes,
    pollMs,
  } = options;
  const realtimeKey =
    realtimeTypes === undefined
      ? ""
      : realtimeTypes === "*"
        ? "*"
        : realtimeTypes.join(",");
  const realtimeMatcher = matcherFromKey(realtimeKey);
  const activeRealtimeMatcher =
    enabled && input ? realtimeMatcher : null;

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

  // Partage d'état : une mutation dans un composant (ex. liste de
  // notifications) met immédiatement à jour les autres composants abonnés à
  // la même clé de cache (ex. cloche) sans requête supplémentaire.
  useEffect(() => {
    if (!enabled) return;
    return subscribeCache(cacheKey, () => {
      const entry = readCache<T>(cacheKey);
      setState((current) => {
        if (current.key !== requestKey) return current;
        if (!entry) {
          return current.data === null
            ? current
            : { ...current, data: null };
        }
        if (current.data === entry.data) return current;
        return { ...current, data: entry.data, loading: false, error: null };
      });
    });
  }, [enabled, cacheKey, requestKey]);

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
    if (entry) {
      const matcher = matcherFromKey(realtimeKey);
      const connected = isRealtimeConnected();
      const changedSinceCache = matcher
        ? hasRealtimeEventSince(matcher, entry.updatedAt)
        : false;
      if (!(connected && changedSinceCache)) {
        // Flux temps réel actif : aucune donnée n'a changé depuis le cache.
        if (isCacheFresh(entry, staleMs)) return;
        if (connected && matcher) return;
      }
    }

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
  }, [enabled, input, cacheKey, staleMs, requestKey, handleResult, realtimeKey]);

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

  // Signaux temps réel : revalidation silencieuse (différée si l'onglet est
  // masqué ; le retour au premier plan la déclenchera si un événement a été
  // manqué).
  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      if (
        event.type !== "resync" &&
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      void revalidate();
    },
    [revalidate],
  );
  useRealtime(handleRealtimeEvent, activeRealtimeMatcher);

  // Retour au premier plan : rattrape les événements reçus pendant que
  // l'onglet était masqué, ou revalide si le flux n'est pas connecté.
  useEffect(() => {
    if (!enabled || !input) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const entry = readCache<T>(cacheKey);
      if (entry) {
        const matcher = matcherFromKey(realtimeKey);
        const connected = isRealtimeConnected();
        const changedSinceCache = matcher
          ? hasRealtimeEventSince(matcher, entry.updatedAt)
          : false;
        if (!(connected && changedSinceCache)) {
          if (isCacheFresh(entry, staleMs)) return;
          if (connected && matcher) return;
        }
      }
      void revalidate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, input, cacheKey, staleMs, realtimeKey, revalidate]);

  // Repli par polling uniquement si le flux temps réel n'est pas connecté.
  useEffect(() => {
    if (!enabled || !input || !pollMs) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (isRealtimeConnected()) return;
      void revalidate();
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [enabled, input, pollMs, revalidate]);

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
