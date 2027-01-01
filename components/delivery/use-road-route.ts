"use client";

import { useEffect, useRef, useState } from "react";

import type { Coordinates } from "@/lib/geo";
import type { RoadRoute } from "@/lib/routing";

/** Précision du point de départ (~55 m) : évite un calcul à chaque relevé GPS. */
const FROM_STEP = 0.0005;
const ROUTE_STALE_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 32;

interface RouteCacheEntry {
  route: RoadRoute;
  toKey: string;
  updatedAt: number;
}

const routeCache = new Map<string, RouteCacheEntry>();

function quantizeFrom(value: number): number {
  return Math.round(value / FROM_STEP) * FROM_STEP;
}

function pointKey(point: Coordinates): string {
  return `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;
}

function rememberRoute(
  key: string,
  entry: RouteCacheEntry,
): void {
  routeCache.set(key, entry);
  if (routeCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey !== undefined) routeCache.delete(oldestKey);
  }
}

/**
 * Récupère l'itinéraire routier réel entre deux points via le proxy serveur.
 *
 * Les itinéraires sont conservés en mémoire par couple de points : au retour
 * dans l'écran (ou pour un petit déplacement du livreur), le tracé connaît
 * déjà la réponse et aucun badge de chargement n'apparaît. Le point de départ
 * est arrondi à ~55 m pour limiter les appels pendant un trajet GPS ; le
 * dernier tracé connu pour la même destination reste affiché pendant le calcul
 * silencieux du suivant.
 */
export function useRoadRoute(
  from: Coordinates | null,
  to: Coordinates | null,
): RoadRoute | null {
  const fromLat = from?.latitude;
  const fromLon = from?.longitude;
  const toLat = to?.latitude;
  const toLon = to?.longitude;

  const fromQ =
    fromLat !== undefined && fromLon !== undefined
      ? { latitude: quantizeFrom(fromLat), longitude: quantizeFrom(fromLon) }
      : null;
  const toKey =
    toLat !== undefined && toLon !== undefined
      ? pointKey({ latitude: toLat, longitude: toLon })
      : "";
  const requestKey =
    fromQ && toKey ? `${pointKey(fromQ)}->${toKey}` : "";

  const coordsRef = useRef({
    fromLat,
    fromLon,
    toLat,
    toLon,
  });

  useEffect(() => {
    coordsRef.current = { fromLat, fromLon, toLat, toLon };
  }, [fromLat, fromLon, toLat, toLon]);

  const [state, setState] = useState<{
    key: string;
    toKey: string;
    route: RoadRoute;
  } | null>(() => {
    if (!requestKey) return null;
    const cached = routeCache.get(requestKey);
    return cached
      ? { key: requestKey, toKey: cached.toKey, route: cached.route }
      : null;
  });

  useEffect(() => {
    if (!requestKey) return;
    const cached = routeCache.get(requestKey);
    if (cached && Date.now() - cached.updatedAt < ROUTE_STALE_MS) return;

    const coords = coordsRef.current;
    if (
      coords.fromLat === undefined ||
      coords.fromLon === undefined ||
      coords.toLat === undefined ||
      coords.toLon === undefined
    ) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      fromLat: String(coords.fromLat),
      fromLon: String(coords.fromLon),
      toLat: String(coords.toLat),
      toLon: String(coords.toLon),
    });

    fetch(`/api/routing/route?${params.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json().catch(() => null)) as
          | { route?: RoadRoute }
          | null;
        if (data?.route) {
          rememberRoute(requestKey, {
            route: data.route,
            toKey,
            updatedAt: Date.now(),
          });
          setState({ key: requestKey, toKey, route: data.route });
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [requestKey, toKey]);

  if (state && state.key === requestKey) return state.route;

  const cached = requestKey ? routeCache.get(requestKey) : undefined;
  if (cached) return cached.route;

  // Le livreur a bougé (nouvelle clé, même destination) : on garde le tracé
  // précédent le temps du calcul silencieux du nouveau.
  if (state && toKey && state.toKey === toKey) return state.route;

  return null;
}
