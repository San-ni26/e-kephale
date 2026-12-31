/** Types et formatage partagés pour le routage routier (OSRM + repli). */

export type RouteSource = "osrm" | "fallback";

export interface RoadRoute {
  /** Polyligne au format Leaflet `[latitude, longitude]`. */
  coordinates: [number, number][];
  distanceM: number;
  durationS: number;
  source: RouteSource;
}

export function formatRouteDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest}`;
}

export function formatRouteDistance(distanceM: number): string {
  const km = Math.max(0, distanceM) / 1000;
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)} km`;
}
