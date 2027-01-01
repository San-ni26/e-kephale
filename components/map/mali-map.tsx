"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import L from "leaflet";
import {
  Loader2,
  LocateFixed,
  Maximize2,
  Minus,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { TileLayer, useMap } from "react-leaflet";

import { ActivityMapContainer } from "@/components/map/activity-map-container";
import {
  MALI_CENTER,
  MALI_FIT_BOUNDS,
  MALI_MAX_BOUNDS,
  MALI_ZOOM,
} from "@/lib/mali-geo";
import { cn } from "@/lib/utils";

import "leaflet/dist/leaflet.css";

const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

export interface MaliMapProps {
  center?: [number, number];
  zoom?: number;
  className?: string;
  children?: ReactNode;
  scrollWheelZoom?: boolean;
  /** Affiche les contrôles personnalisés (zoom, ma position, recentrage). */
  zoomControl?: boolean;
  /** Zone vers laquelle le bouton « Recentrer » recadre la carte. */
  recenterBounds?: [[number, number], [number, number]] | null;
  /** Affiche le bouton de géolocalisation (ma position). */
  showLocate?: boolean;
  /** Décale l'attribution au-dessus de la navigation flottante (mobile). */
  overlayNav?: boolean;
}

function MapLifecycle() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    const timer = window.setTimeout(() => map.invalidateSize(), 120);
    const secondTimer = window.setTimeout(() => map.invalidateSize(), 400);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    observer?.observe(container);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(secondTimer);
      observer?.disconnect();
    };
  }, [map]);

  return null;
}

function MapControls({
  recenterBounds,
  showLocate = true,
}: {
  recenterBounds?: [[number, number], [number, number]] | null;
  showLocate?: boolean;
}) {
  const map = useMap();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    L.DomEvent.disableClickPropagation(element);
    L.DomEvent.disableScrollPropagation(element);
    return () => {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
    };
  }, []);

  function handleZoomIn() {
    map.zoomIn(1, { animate: true });
  }

  function handleZoomOut() {
    map.zoomOut(1, { animate: true });
  }

  function handleRecenter() {
    if (recenterBounds) {
      const [[south, west], [north, east]] = recenterBounds;
      if (north - south < 0.0008 && east - west < 0.0008) {
        map.flyTo([(south + north) / 2, (west + east) / 2], 15, {
          duration: 0.65,
        });
      } else {
        map.flyToBounds(L.latLngBounds(recenterBounds), {
          padding: [38, 38],
          maxZoom: 15,
          duration: 0.65,
        });
      }
      return;
    }
    map.flyToBounds(L.latLngBounds(MALI_FIT_BOUNDS), {
      padding: [14, 14],
      maxZoom: 6,
      duration: 0.65,
    });
  }

  function handleLocate() {
    if (!("geolocation" in navigator)) {
      toast.error("La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const latlng: [number, number] = [
          position.coords.latitude,
          position.coords.longitude,
        ];
        if (userMarkerRef.current) {
          userMarkerRef.current.setLatLng(latlng);
        } else {
          userMarkerRef.current = L.circleMarker(latlng, {
            radius: 7,
            color: "#ffffff",
            weight: 3,
            fillColor: "#2563eb",
            fillOpacity: 1,
            interactive: false,
          }).addTo(map);
        }
        userMarkerRef.current.bringToFront();
        map.flyTo(latlng, Math.max(map.getZoom(), 15), { duration: 0.65 });
      },
      (geoError) => {
        setLocating(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          toast.error(
            "Localisation refusée. Autorisez l'accès dans votre navigateur.",
          );
        } else {
          toast.error("Position indisponible pour le moment.");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <div
      ref={containerRef}
      className="ek-map-controls"
      role="group"
      aria-label="Contrôles de la carte"
    >
      <div className="ek-map-control-group">
        <button
          type="button"
          className="ek-map-control-btn"
          onClick={handleZoomIn}
          aria-label="Zoomer"
          title="Zoomer"
        >
          <Plus />
        </button>
        <span className="ek-map-control-sep" aria-hidden="true" />
        <button
          type="button"
          className="ek-map-control-btn"
          onClick={handleZoomOut}
          aria-label="Dézoomer"
          title="Dézoomer"
        >
          <Minus />
        </button>
      </div>
      <div className="ek-map-control-group">
        {showLocate && (
          <button
            type="button"
            className="ek-map-control-btn"
            onClick={handleLocate}
            disabled={locating}
            aria-label="Centrer sur ma position"
            title="Ma position"
          >
            {locating ? (
              <Loader2 className="animate-spin" />
            ) : (
              <LocateFixed />
            )}
          </button>
        )}
        <button
          type="button"
          className="ek-map-control-btn"
          onClick={handleRecenter}
          aria-label="Recentrer la carte"
          title="Recentrer la carte"
        >
          <Maximize2 />
        </button>
      </div>
    </div>
  );
}

/**
 * Carte interactive basée sur les tuiles OpenStreetMap (solution temporaire
 * en attendant la finalisation du fond de carte Mali auto-hébergé). Les
 * contrôles personnalisés (zoom, recentrage, ma position) et les surcouches
 * Leaflet (marqueurs, itinéraires, positions en direct) sont ajoutés via
 * `children`.
 */
export function MaliMap({
  center = MALI_CENTER,
  zoom = MALI_ZOOM,
  className,
  children,
  scrollWheelZoom = true,
  zoomControl = true,
  recenterBounds = null,
  showLocate = true,
  overlayNav = false,
}: MaliMapProps) {
  return (
    <div className={cn("relative h-full w-full overflow-hidden", className)}>
      <ActivityMapContainer
        center={center}
        zoom={zoom}
        minZoom={4}
        maxZoom={19}
        zoomSnap={0.25}
        zoomDelta={0.5}
        wheelPxPerZoomLevel={120}
        wheelDebounceTime={40}
        maxBounds={MALI_MAX_BOUNDS}
        maxBoundsViscosity={0.75}
        scrollWheelZoom={scrollWheelZoom}
        zoomControl={false}
        attributionControl={false}
        dragging
        touchZoom
        doubleClickZoom
        boxZoom
        keyboard
        className="h-full w-full"
      >
        <MapLifecycle />
        <TileLayer
          url={OSM_TILE_URL}
          attribution={OSM_ATTRIBUTION}
          maxZoom={19}
          className="ek-osm-tiles"
        />
        {zoomControl && (
          <MapControls
            recenterBounds={recenterBounds}
            showLocate={showLocate}
          />
        )}
        {children}
      </ActivityMapContainer>
      <span
        className={cn(
          "pointer-events-none absolute bottom-0.5 left-1 z-[500] max-w-[calc(100%-0.5rem)] truncate rounded bg-background/70 px-1.5 py-0.5 text-[9px] leading-none text-muted-foreground backdrop-blur-sm",
          overlayNav &&
            "max-lg:bottom-[calc(4.75rem+env(safe-area-inset-bottom))]",
        )}
      >
        © OpenStreetMap contributors
      </span>
    </div>
  );
}
