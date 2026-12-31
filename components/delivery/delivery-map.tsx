"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Marker, Polyline, useMap } from "react-leaflet";
import { Loader2, Navigation } from "lucide-react";

import { MaliMap } from "@/components/map/mali-map";
import { useRoadRoute } from "@/components/delivery/use-road-route";
import type { Coordinates } from "@/lib/geo";
import {
  deliveryMapMode,
  type DeliveryMapMode,
} from "@/lib/order-status";
import type { OrderStatus } from "@/lib/types";
import {
  formatRouteDistance,
  formatRouteDuration,
} from "@/lib/routing";
import { cn } from "@/lib/utils";

interface DeliveryMapProps {
  business: Coordinates & { name: string };
  destination: Coordinates;
  courier: Coordinates | null;
  status?: OrderStatus;
  mode?: DeliveryMapMode;
  className?: string;
  showRouteBadge?: boolean;
}

function markerIcon(
  label: string,
  background: string,
  color: string,
  border: string,
): L.DivIcon {
  return L.divIcon({
    className: "ek-delivery-marker",
    html: `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9999px;background:${background};color:${color};border:2px solid ${border};box-shadow:0 4px 12px rgba(0,0,0,0.3);font:700 11px/1 system-ui,-apple-system,sans-serif">${label}</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

const businessIcon = markerIcon("B", "#111111", "#ffffff", "#ffffff");
const destinationIcon = markerIcon("C", "#ffffff", "#111111", "rgba(17,17,17,0.9)");
const courierIcon = L.divIcon({
  className: "ek-delivery-courier",
  html: '<span class="ek-courier-dot"></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

/**
 * Marqueur du livreur animé en douceur entre deux positions reçues
 * (mise à jour Leaflet impérative, sans re-render React à chaque frame).
 */
function AnimatedCourierMarker({ position }: { position: Coordinates }) {
  const markerRef = useRef<L.Marker | null>(null);
  const currentRef = useRef<Coordinates>(position);
  const [initialPosition] = useState<[number, number]>(() => [
    position.latitude,
    position.longitude,
  ]);
  const targetLat = position.latitude;
  const targetLon = position.longitude;

  useEffect(() => {
    const target = { latitude: targetLat, longitude: targetLon };
    const start = currentRef.current;
    if (start.latitude === target.latitude && start.longitude === target.longitude) {
      return;
    }
    const marker = markerRef.current;
    if (!marker) {
      currentRef.current = target;
      return;
    }

    const startedAt = performance.now();
    const duration = 1300;
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const latitude =
        start.latitude + (target.latitude - start.latitude) * eased;
      const longitude =
        start.longitude + (target.longitude - start.longitude) * eased;
      currentRef.current = { latitude, longitude };
      marker.setLatLng([latitude, longitude]);
      if (progress < 1) {
        frame = window.requestAnimationFrame(tick);
      }
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [targetLat, targetLon]);

  return (
    <Marker
      ref={markerRef}
      position={initialPosition}
      icon={courierIcon}
      title="Position du livreur"
      interactive={false}
      keyboard={false}
    />
  );
}

function FitRoute({
  mode,
  business,
  destination,
  courier,
  route,
}: {
  mode: DeliveryMapMode;
  business: Coordinates;
  destination: Coordinates;
  courier: Coordinates | null;
  route: [number, number][] | null;
}) {
  const map = useMap();
  const courierLatitude = courier?.latitude ?? null;
  const courierLongitude = courier?.longitude ?? null;
  const focusKey = `${mode}|${business.latitude.toFixed(5)},${business.longitude.toFixed(5)}|${destination.latitude.toFixed(5)},${destination.longitude.toFixed(5)}`;
  const lastFocusKeyRef = useRef<string>("");
  const routeFittedKeyRef = useRef<string>("");

  useEffect(() => {
    let changed = false;
    const routeAvailable = Boolean(route && route.length > 1);

    if (lastFocusKeyRef.current !== focusKey) {
      lastFocusKeyRef.current = focusKey;
      routeFittedKeyRef.current = "";
      changed = true;

      const fitPoints: [number, number][] = [];
      if (mode === "to-business") {
        fitPoints.push([business.latitude, business.longitude]);
        if (courierLatitude !== null && courierLongitude !== null) {
          fitPoints.push([courierLatitude, courierLongitude]);
        }
      } else if (mode === "to-customer") {
        fitPoints.push([business.latitude, business.longitude]);
        fitPoints.push([destination.latitude, destination.longitude]);
      } else {
        fitPoints.push([business.latitude, business.longitude]);
        fitPoints.push([destination.latitude, destination.longitude]);
        if (courierLatitude !== null && courierLongitude !== null) {
          fitPoints.push([courierLatitude, courierLongitude]);
        }
      }
      if (fitPoints.length === 1) {
        map.setView(fitPoints[0]!, Math.min(15, map.getMaxZoom()), {
          animate: false,
        });
      } else if (fitPoints.length > 1) {
        map.fitBounds(L.latLngBounds(fitPoints), {
          padding: [36, 36],
          maxZoom: 16,
          animate: false,
        });
      }
    }

    // Un seul cadrage sur le tracé réel par étape : les mises à jour de
    // position du livreur ne doivent pas voler le zoom ou le déplacement.
    if (routeAvailable && routeFittedKeyRef.current !== focusKey) {
      routeFittedKeyRef.current = focusKey;
      changed = true;
      const fitPoints: [number, number][] = [
        [business.latitude, business.longitude],
        [destination.latitude, destination.longitude],
      ];
      if (courierLatitude !== null && courierLongitude !== null) {
        fitPoints.push([courierLatitude, courierLongitude]);
      }
      if (route) fitPoints.push(...route);
      map.fitBounds(L.latLngBounds(fitPoints), {
        padding: [36, 36],
        maxZoom: 16,
        animate: false,
      });
    }

    if (changed) {
      const timer = window.setTimeout(() => map.invalidateSize(), 120);
      return () => window.clearTimeout(timer);
    }
  }, [
    map,
    mode,
    business.latitude,
    business.longitude,
    destination.latitude,
    destination.longitude,
    courierLatitude,
    courierLongitude,
    route,
    focusKey,
  ]);

  return null;
}

function boundsOfPoints(
  points: [number, number][],
  minSpan = 0.002,
): [[number, number], [number, number]] | null {
  if (points.length === 0) return null;
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  for (const [lat, lon] of points) {
    if (lat < south) south = lat;
    if (lat > north) north = lat;
    if (lon < west) west = lon;
    if (lon > east) east = lon;
  }
  const latCenter = (south + north) / 2;
  const lonCenter = (west + east) / 2;
  if (north - south < minSpan) {
    south = latCenter - minSpan / 2;
    north = latCenter + minSpan / 2;
  }
  if (east - west < minSpan) {
    west = lonCenter - minSpan / 2;
    east = lonCenter + minSpan / 2;
  }
  return [
    [south, west],
    [north, east],
  ];
}

/** Carte d'itinéraire routier réel : boutique, client, livreur et tracé OSRM. */
export function DeliveryMap({
  business,
  destination,
  courier,
  status,
  mode,
  className,
  showRouteBadge = true,
}: DeliveryMapProps) {
  const resolvedMode = mode ?? (status ? deliveryMapMode(status) : "overview");

  const routeFrom = useMemo<Coordinates | null>(() => {
    if (resolvedMode === "to-business") return courier;
    if (resolvedMode === "to-customer") {
      return {
        latitude: business.latitude,
        longitude: business.longitude,
      };
    }
    return null;
  }, [resolvedMode, courier, business.latitude, business.longitude]);

  const routeTo = useMemo<Coordinates | null>(() => {
    if (resolvedMode === "to-business") {
      return { latitude: business.latitude, longitude: business.longitude };
    }
    if (resolvedMode === "to-customer") return destination;
    return null;
  }, [resolvedMode, business.latitude, business.longitude, destination]);

  const route = useRoadRoute(routeFrom, routeTo);
  const routeCoordinates = route?.coordinates ?? null;
  const routePending = Boolean(routeFrom && routeTo && !route);

  const recenterBounds = useMemo(() => {
    const points: [number, number][] = [
      [business.latitude, business.longitude],
      [destination.latitude, destination.longitude],
    ];
    if (courier) {
      points.push([courier.latitude, courier.longitude]);
    }
    if (routeCoordinates) {
      points.push(...routeCoordinates);
    }
    return boundsOfPoints(points);
  }, [
    business.latitude,
    business.longitude,
    destination.latitude,
    destination.longitude,
    courier,
    routeCoordinates,
  ]);

  return (
    <div
      className={cn(
        "relative h-56 w-full overflow-hidden rounded-xl border border-border/70",
        className,
      )}
    >
      <MaliMap
        center={[business.latitude, business.longitude]}
        zoom={14}
        recenterBounds={recenterBounds}
      >
        <FitRoute
          mode={resolvedMode}
          business={business}
          destination={destination}
          courier={courier}
          route={routeCoordinates}
        />

        {routeCoordinates && (
          <>
            <Polyline
              positions={routeCoordinates}
              interactive={false}
              pathOptions={{ className: "ek-route-casing", weight: 7 }}
            />
            <Polyline
              positions={routeCoordinates}
              interactive={false}
              pathOptions={{
                className:
                  route?.source === "fallback"
                    ? "ek-route-line ek-route-fallback"
                    : "ek-route-line",
                weight: 4,
              }}
            />
          </>
        )}

        <Marker
          position={[business.latitude, business.longitude]}
          icon={businessIcon}
          title={`Boutique : ${business.name}`}
          interactive={false}
          keyboard={false}
        />
        <Marker
          position={[destination.latitude, destination.longitude]}
          icon={destinationIcon}
          title="Lieu de livraison"
          interactive={false}
          keyboard={false}
        />
        {courier && <AnimatedCourierMarker position={courier} />}
      </MaliMap>

      {showRouteBadge && resolvedMode !== "overview" && (
        <div className="pointer-events-none absolute left-2 top-2 z-[450] flex items-center gap-1.5 rounded-full border border-border/70 bg-background/90 px-2.5 py-1 text-[10px] font-medium shadow-sm backdrop-blur">
          {routePending ? (
            <>
              <Loader2 className="size-3 animate-spin" />
              Calcul de l&apos;itinéraire…
            </>
          ) : route ? (
            <>
              <Navigation className="size-3" />
              {formatRouteDistance(route.distanceM)} ·{" "}
              {formatRouteDuration(route.durationS)}
              {route.source === "fallback" && (
                <span className="text-amber-600 dark:text-amber-400">
                  · trajet direct
                </span>
              )}
            </>
          ) : (
            <span className="text-muted-foreground">Itinéraire indisponible</span>
          )}
        </div>
      )}
    </div>
  );
}
