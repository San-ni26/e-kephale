"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { Marker, useMap } from "react-leaflet";

import { MaliMap } from "@/components/map/mali-map";
import type { Business } from "@/lib/types";

export interface MapFocus {
  latitude: number;
  longitude: number;
  zoom?: number;
}

interface BusinessMapProps {
  businesses: Business[];
  selectedId: string | null;
  onSelect: (businessId: string) => void;
  focus: MapFocus | null;
  focusKey: number;
  userPosition: { latitude: number; longitude: number } | null;
}

const DEFAULT_CENTER: [number, number] = [12.6392, -8.0029];
const DEFAULT_ZOOM = 12.5;

function shortLabel(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

function makeBusinessIcon(business: Business, active: boolean): L.DivIcon {
  const bg = active ? "#111111" : "#ffffff";
  const fg = active ? "#ffffff" : "#111111";
  const border = active ? "#ffffff" : "rgba(17,17,17,0.9)";
  const scale = active ? 1.12 : 1;
  return L.divIcon({
    className: "ek-map-marker",
    html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:${bg};color:${fg};border:2px solid ${border};box-shadow:0 4px 14px rgba(0,0,0,0.28);font:700 11px/1 system-ui,-apple-system,sans-serif;letter-spacing:0.02em;transform:scale(${scale});transition:transform .15s ease, background .15s ease">${shortLabel(business.name)}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

const userIcon = L.divIcon({
  className: "ek-map-user",
  html: '<span class="ek-user-dot"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function MapController({
  focus,
  focusKey,
  userPosition,
}: {
  focus: MapFocus | null;
  focusKey: number;
  userPosition: { latitude: number; longitude: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!focus) return;
    const zoom = Math.max(focus.zoom ?? 15, 12);
    if (map.getZoom() >= zoom) {
      map.panTo([focus.latitude, focus.longitude], {
        animate: true,
        duration: 0.5,
      });
    } else {
      map.flyTo([focus.latitude, focus.longitude], zoom, { duration: 0.6 });
    }
    // focusKey forces a re-run even when focusing the same coordinates again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, map]);

  return userPosition ? (
    <Marker
      position={[userPosition.latitude, userPosition.longitude]}
      icon={userIcon}
      interactive={false}
      keyboard={false}
    />
  ) : null;
}

function boundsOfPoints(
  points: [number, number][],
  minSpan = 0.004,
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

/** Carte des commerces sur le fond Mali auto-hébergé (sans tuiles externes). */
export function BusinessMap({
  businesses,
  selectedId,
  onSelect,
  focus,
  focusKey,
  userPosition,
}: BusinessMapProps) {
  const icons = useMemo(() => {
    const map = new Map<string, L.DivIcon>();
    for (const business of businesses) {
      map.set(
        business.id,
        makeBusinessIcon(business, business.id === selectedId),
      );
    }
    return map;
  }, [businesses, selectedId]);

  const recenterBounds = useMemo(() => {
    const points: [number, number][] = businesses.map((business) => [
      business.latitude,
      business.longitude,
    ]);
    if (userPosition) {
      points.push([userPosition.latitude, userPosition.longitude]);
    }
    return boundsOfPoints(points);
  }, [businesses, userPosition]);

  return (
    <MaliMap
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      scrollWheelZoom
      zoomControl
      recenterBounds={recenterBounds}
      showLocate={false}
      overlayNav
      className="h-full w-full"
    >
      <MapController
        focus={focus}
        focusKey={focusKey}
        userPosition={userPosition}
      />
      {businesses.map((business) => (
        <Marker
          key={business.id}
          position={[business.latitude, business.longitude]}
          icon={icons.get(business.id)}
          title={business.name}
          alt={business.name}
          zIndexOffset={business.id === selectedId ? 1000 : 0}
          eventHandlers={{
            click: () => onSelect(business.id),
          }}
        />
      ))}
    </MaliMap>
  );
}
