"use client";

import { useEffect, useState } from "react";

import type { Coordinates } from "@/lib/geo";
import type { RoadRoute } from "@/lib/routing";

function pointKey(point: Coordinates): string {
  return `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;
}

/**
 * Récupère l'itinéraire routier réel entre deux points via le proxy serveur.
 * Le résultat n'est retourné que s'il correspond aux coordonnées demandées,
 * ce qui évite d'afficher un ancien tracé pendant le chargement du nouveau.
 */
export function useRoadRoute(
  from: Coordinates | null,
  to: Coordinates | null,
): RoadRoute | null {
  const fromLat = from?.latitude;
  const fromLon = from?.longitude;
  const toLat = to?.latitude;
  const toLon = to?.longitude;
  const requestKey =
    fromLat !== undefined &&
    fromLon !== undefined &&
    toLat !== undefined &&
    toLon !== undefined
      ? `${pointKey({ latitude: fromLat, longitude: fromLon })}->${pointKey({
          latitude: toLat,
          longitude: toLon,
        })}`
      : "";

  const [state, setState] = useState<{
    key: string;
    route: RoadRoute;
  } | null>(null);

  useEffect(() => {
    if (
      !requestKey ||
      fromLat === undefined ||
      fromLon === undefined ||
      toLat === undefined ||
      toLon === undefined
    ) {
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({
      fromLat: String(fromLat),
      fromLon: String(fromLon),
      toLat: String(toLat),
      toLon: String(toLon),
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
          setState({ key: requestKey, route: data.route });
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [requestKey, fromLat, fromLon, toLat, toLon]);

  return state && state.key === requestKey ? state.route : null;
}
