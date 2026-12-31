import { connection, NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { getServerEnv } from "@/lib/env";
import { haversineKm } from "@/lib/geo";
import { getRedis } from "@/lib/redis";
import { rateLimit } from "@/lib/rate-limit";
import type { RoadRoute } from "@/lib/routing";
import {
  firstIssueMessage,
  routeQuerySchema,
  toApiIssues,
} from "@/lib/validation";

interface Coordinates {
  latitude: number;
  longitude: number;
}

const CACHE_PREFIX = "ek:route:v1:";

function routeCacheKey(
  from: Coordinates,
  to: Coordinates,
): string {
  return `${CACHE_PREFIX}${from.latitude.toFixed(5)},${from.longitude.toFixed(5)}:${to.latitude.toFixed(5)},${to.longitude.toFixed(5)}`;
}

async function cacheGet(key: string): Promise<RoadRoute | null> {
  try {
    const redis = getRedis();
    const value = await Promise.race([
      redis.get(key),
      new Promise<string | null>((resolve) =>
        setTimeout(() => resolve(null), 350),
      ),
    ]);
    if (!value) return null;
    return JSON.parse(value) as RoadRoute;
  } catch {
    return null;
  }
}

async function cacheSet(key: string, route: RoadRoute): Promise<void> {
  try {
    const ttl = route.source === "osrm" ? 3600 : 60;
    await getRedis().set(key, JSON.stringify(route), "EX", ttl);
  } catch {
    // Le cache est un accélérateur : une panne Redis ne doit pas casser l'itinéraire.
  }
}

function fallbackRoute(from: Coordinates, to: Coordinates): RoadRoute {
  const distanceKm = haversineKm(from, to);
  return {
    coordinates: [
      [from.latitude, from.longitude],
      [to.latitude, to.longitude],
    ],
    distanceM: distanceKm * 1000,
    // Estimation prudente à 30 km/h en attendant le retour du service de routage.
    durationS: (distanceKm / 30) * 3600,
    source: "fallback",
  };
}

async function fetchOsrmRoute(
  from: Coordinates,
  to: Coordinates,
  baseUrl: string,
  timeoutMs: number,
): Promise<RoadRoute | null> {
  const coords = `${from.longitude.toFixed(6)},${from.latitude.toFixed(6)};${to.longitude.toFixed(6)},${to.latitude.toFixed(6)}`;
  const params = new URLSearchParams({
    overview: "full",
    geometries: "geojson",
    alternatives: "false",
    steps: "false",
  });
  const url = `${baseUrl.replace(/\/+$/, "")}/route/v1/driving/${coords}?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "e-Kephale/1.0 (routing proxy)",
      },
      cache: "no-store",
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: number[][] };
      }>;
    };
    const best = payload.routes?.[0];
    if (payload.code !== "Ok" || !best) return null;

    const raw = best.geometry?.coordinates;
    if (!Array.isArray(raw) || raw.length < 2) return null;

    const coordinates: [number, number][] = [];
    for (const point of raw) {
      if (!Array.isArray(point) || point.length < 2) continue;
      const lon = Number(point[0]);
      const lat = Number(point[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      coordinates.push([
        Number(lat.toFixed(6)),
        Number(lon.toFixed(6)),
      ]);
    }
    if (coordinates.length < 2) return null;

    return {
      coordinates,
      distanceM: Math.max(0, Number(best.distance) || 0),
      durationS: Math.max(0, Number(best.duration) || 0),
      source: "osrm",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET /api/routing/route — itinéraire routier réel via OSRM (proxy serveur).
 * Query : fromLat, fromLon, toLat, toLon.
 * Cache Redis par paire de coordonnées, repli en ligne directe si OSRM échoue.
 */
export async function GET(request: Request) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limit = await rateLimit({
    key: `routing:${auth.user.id}`,
    limit: 120,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de demandes d'itinéraire. Patientez un instant." },
      { status: 429 },
    );
  }

  const url = new URL(request.url);
  const parsed = routeQuerySchema.safeParse({
    fromLat: url.searchParams.get("fromLat") ?? undefined,
    fromLon: url.searchParams.get("fromLon") ?? undefined,
    toLat: url.searchParams.get("toLat") ?? undefined,
    toLon: url.searchParams.get("toLon") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const from: Coordinates = {
    latitude: parsed.data.fromLat,
    longitude: parsed.data.fromLon,
  };
  const to: Coordinates = {
    latitude: parsed.data.toLat,
    longitude: parsed.data.toLon,
  };

  const key = routeCacheKey(from, to);
  const cached = await cacheGet(key);
  if (cached) {
    return NextResponse.json(
      { route: cached },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const env = getServerEnv();
  const route =
    (await fetchOsrmRoute(
      from,
      to,
      env.OSRM_BASE_URL,
      env.OSRM_TIMEOUT_MS,
    )) ?? fallbackRoute(from, to);
  await cacheSet(key, route);

  return NextResponse.json(
    { route },
    { headers: { "Cache-Control": "no-store" } },
  );
}
