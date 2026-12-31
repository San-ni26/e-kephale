"use client";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { Marker, Tooltip, useMap } from "react-leaflet";

import { MaliMap } from "@/components/map/mali-map";
import { formatKm, type Coordinates } from "@/lib/geo";
import { cn } from "@/lib/utils";

export interface NearbyShop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  distanceKm: number | null;
  orderCount: number;
}

interface NearbyShopsMapProps {
  shops: NearbyShop[];
  userPosition: Coordinates | null;
  onSelectShop?: (businessId: string) => void;
  className?: string;
}

function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

function shopIcon(name: string): L.DivIcon {
  return L.divIcon({
    className: "ek-nearby-shop-marker",
    html: `<div style="display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9999px;background:#111111;color:#ffffff;border:2px solid #ffffff;box-shadow:0 4px 14px rgba(0,0,0,0.32);font:700 10px/1 system-ui,-apple-system,sans-serif;letter-spacing:0.02em">${initials(name)}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

const userIcon = L.divIcon({
  className: "ek-map-user",
  html: '<span class="ek-user-dot"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function FitShops({
  shops,
  userPosition,
}: {
  shops: NearbyShop[];
  userPosition: Coordinates | null;
}) {
  const map = useMap();
  const shopsKey = shops.map((shop) => shop.id).join(",");
  const fitKey = `${shopsKey}|${userPosition ? "user" : "nouser"}`;
  const lastFitKeyRef = useRef<string>("");

  useEffect(() => {
    const fitPoints: [number, number][] = shops.map((shop) => [
      shop.latitude,
      shop.longitude,
    ]);
    if (userPosition) {
      fitPoints.push([userPosition.latitude, userPosition.longitude]);
    }
    if (fitPoints.length === 0) return;
    // Ne recadre que lorsque la liste de boutiques change (ou à l'arrivée de
    // la position) : les mises à jour GPS ne doivent pas voler le zoom/pan.
    if (lastFitKeyRef.current === fitKey) return;
    lastFitKeyRef.current = fitKey;
    if (fitPoints.length === 1) {
      map.setView(fitPoints[0]!, 14, { animate: false });
    } else {
      map.fitBounds(L.latLngBounds(fitPoints), {
        padding: [34, 34],
        maxZoom: 14.5,
        animate: false,
      });
    }
    const timer = window.setTimeout(() => map.invalidateSize(), 120);
    return () => window.clearTimeout(timer);
  }, [map, fitKey, shops, userPosition]);

  return null;
}

function boundsOfPoints(
  points: [number, number][],
  minSpan = 0.003,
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

/** Carte des boutiques proposant des commandes autour du livreur. */
export function NearbyShopsMap({
  shops,
  userPosition,
  onSelectShop,
  className,
}: NearbyShopsMapProps) {
  const icons = useMemo(() => {
    const map = new Map<string, L.DivIcon>();
    for (const shop of shops) {
      map.set(shop.id, shopIcon(shop.name));
    }
    return map;
  }, [shops]);

  const recenterBounds = useMemo(() => {
    const points: [number, number][] = shops.map((shop) => [
      shop.latitude,
      shop.longitude,
    ]);
    if (userPosition) {
      points.push([userPosition.latitude, userPosition.longitude]);
    }
    return boundsOfPoints(points);
  }, [shops, userPosition]);

  return (
    <div
      className={cn(
        "relative h-56 w-full overflow-hidden rounded-xl border border-border/70",
        className,
      )}
    >
      <MaliMap
        center={
          userPosition
            ? [userPosition.latitude, userPosition.longitude]
            : [12.6392, -8.0029]
        }
        zoom={12.5}
        recenterBounds={recenterBounds}
      >
        <FitShops shops={shops} userPosition={userPosition} />
        {shops.map((shop) => (
          <Marker
            key={shop.id}
            position={[shop.latitude, shop.longitude]}
            icon={icons.get(shop.id) ?? shopIcon(shop.name)}
            title={shop.name}
            eventHandlers={
              onSelectShop
                ? { click: () => onSelectShop(shop.id) }
                : undefined
            }
          >
            <Tooltip direction="top" offset={[0, -18]} opacity={1}>
              <span className="font-medium">{shop.name}</span>
              <br />
              {shop.orderCount} commande{shop.orderCount > 1 ? "s" : ""}
              {shop.distanceKm !== null
                ? ` · à ${formatKm(shop.distanceKm)}`
                : ""}
            </Tooltip>
          </Marker>
        ))}
        {userPosition && (
          <Marker
            position={[userPosition.latitude, userPosition.longitude]}
            icon={userIcon}
            interactive={false}
            keyboard={false}
          />
        )}
      </MaliMap>
      <span className="pointer-events-none absolute left-2 top-2 z-[450] rounded-full border border-border/70 bg-background/90 px-2.5 py-1 text-[10px] font-medium shadow-sm backdrop-blur">
        {shops.length} boutique{shops.length > 1 ? "s" : ""} · point bleu : vous
      </span>
    </div>
  );
}
