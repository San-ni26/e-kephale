"use client";

import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";

import { MALI_ROADS, type MaliRoad, type MaliRoadClass } from "@/lib/mali-geo";

interface RoadStyleSpec {
  /** Zoom minimal d'affichage. */
  minZoom: number;
  fillVar: string;
  fillFallback: string;
  casingVar: string;
  casingFallback: string;
  baseFill: number;
  stepFill: number;
  maxFill: number;
  baseExtra: number;
  stepExtra: number;
  maxExtra: number;
}

const ROAD_CLASSES: MaliRoadClass[] = [
  "local",
  "tertiary",
  "secondary",
  "primary",
  "trunk",
];

const ROAD_STYLES: Record<MaliRoadClass, RoadStyleSpec> = {
  trunk: {
    minZoom: 4,
    fillVar: "--mali-road-trunk",
    fillFallback: "#f7a93c",
    casingVar: "--mali-road-trunk-casing",
    casingFallback: "#c97e1c",
    baseFill: 1.5,
    stepFill: 0.38,
    maxFill: 7,
    baseExtra: 1.2,
    stepExtra: 0.14,
    maxExtra: 2.8,
  },
  primary: {
    minZoom: 5,
    fillVar: "--mali-road-primary",
    fillFallback: "#fbc95c",
    casingVar: "--mali-road-primary-casing",
    casingFallback: "#d6a43e",
    baseFill: 1.2,
    stepFill: 0.32,
    maxFill: 5.5,
    baseExtra: 1.1,
    stepExtra: 0.12,
    maxExtra: 2.4,
  },
  secondary: {
    minZoom: 6,
    fillVar: "--mali-road-secondary",
    fillFallback: "#fce8a6",
    casingVar: "--mali-road-secondary-casing",
    casingFallback: "#dcc67f",
    baseFill: 1,
    stepFill: 0.28,
    maxFill: 4.2,
    baseExtra: 1,
    stepExtra: 0.1,
    maxExtra: 2.1,
  },
  tertiary: {
    minZoom: 8,
    fillVar: "--mali-road-tertiary",
    fillFallback: "#fffdf8",
    casingVar: "--mali-road-tertiary-casing",
    casingFallback: "#d8d1c1",
    baseFill: 0.8,
    stepFill: 0.24,
    maxFill: 3.4,
    baseExtra: 0.9,
    stepExtra: 0.09,
    maxExtra: 1.8,
  },
  local: {
    minZoom: 11.5,
    fillVar: "--mali-road-local",
    fillFallback: "#ffffff",
    casingVar: "--mali-road-local-casing",
    casingFallback: "#e3ded2",
    baseFill: 0.9,
    stepFill: 0.25,
    maxFill: 2.8,
    baseExtra: 1.5,
    stepExtra: 0.14,
    maxExtra: 1.8,
  },
};

interface PreparedRoad {
  cls: MaliRoadClass;
  coordinates: [number, number][];
  bounds: [[number, number], [number, number]];
}

// Emprise de Bamako : les rues locales ne sont chargées qu'à l'approche de la ville.
const BAMAKO_STREETS_BOUNDS = L.latLngBounds(
  [12.35, -8.35],
  [12.95, -7.65],
);

function prepareRoads(roads: MaliRoad[]): PreparedRoad[] {
  return roads.map((road) => {
    let minLat = Infinity;
    let minLon = Infinity;
    let maxLat = -Infinity;
    let maxLon = -Infinity;
    for (const [lat, lon] of road.p) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }
    return {
      cls: road.c,
      coordinates: road.p,
      bounds: [
        [minLat, minLon],
        [maxLat, maxLon],
      ],
    };
  });
}

function computeWidths(spec: RoadStyleSpec, zoom: number) {
  const fillWeight = Math.min(
    spec.maxFill,
    spec.baseFill + Math.max(0, zoom - spec.minZoom) * spec.stepFill,
  );
  const casingWeight =
    fillWeight +
    Math.min(
      spec.maxExtra,
      spec.baseExtra + Math.max(0, zoom - spec.minZoom) * spec.stepExtra,
    );
  return { fillWeight, casingWeight };
}

/**
 * Tracé routier « maison » rendu sur canvas Leaflet : routes nationales
 * (troncs, primaires, secondaires, tertiaires) et rues locales, avec
 * chaussée + liseré, épaisseurs adaptées au zoom et affichage progressif.
 * Les routes sont regroupées par classe en quelques polylignes multi-tracés
 * pour rester fluides même avec des milliers de rues.
 */
export function MaliRoadsLayer() {
  const map = useMap();
  const nationalRoads = useMemo(() => prepareRoads(MALI_ROADS), []);
  const [streetRoads, setStreetRoads] = useState<PreparedRoad[]>([]);

  // Charge les rues de Bamako à la demande, uniquement quand l'utilisateur zoome.
  useEffect(() => {
    let cancelled = false;
    let requested = false;

    const maybeLoad = () => {
      if (requested) return;
      if (map.getZoom() < 10.2) return;
      if (!map.getBounds().intersects(BAMAKO_STREETS_BOUNDS)) return;
      requested = true;
      import("@/lib/data/mali-streets.json")
        .then((module) => {
          if (cancelled) return;
          const raw = (module.default ?? module) as unknown as {
            roads?: MaliRoad[];
          };
          setStreetRoads(prepareRoads(raw.roads ?? []));
        })
        .catch(() => {
          requested = false;
        });
    };

    maybeLoad();
    map.on("zoomend", maybeLoad);
    map.on("moveend", maybeLoad);
    return () => {
      cancelled = true;
      map.off("zoomend", maybeLoad);
      map.off("moveend", maybeLoad);
    };
  }, [map]);

  const prepared = useMemo(
    () => [...nationalRoads, ...streetRoads],
    [nationalRoads, streetRoads],
  );

  useEffect(() => {
    const casingPane =
      map.getPane("maliRoadsCasing") ?? map.createPane("maliRoadsCasing");
    casingPane.style.zIndex = "405";
    casingPane.style.pointerEvents = "none";
    const fillPane =
      map.getPane("maliRoadsFill") ?? map.createPane("maliRoadsFill");
    fillPane.style.zIndex = "410";
    fillPane.style.pointerEvents = "none";

    const casingRenderer = L.canvas({ pane: "maliRoadsCasing", padding: 0.15 });
    const fillRenderer = L.canvas({ pane: "maliRoadsFill", padding: 0.15 });

    const active = new Map<
      MaliRoadClass,
      { casing: L.Polyline; fill: L.Polyline }
    >();
    const grouped = new Map<MaliRoadClass, [number, number][][]>();
    for (const cls of ROAD_CLASSES) grouped.set(cls, []);

    let frame = 0;

    const sync = () => {
      const zoom = map.getZoom();
      const viewport = map.getBounds().pad(0.14);
      const computed = window.getComputedStyle(document.documentElement);

      for (const cls of ROAD_CLASSES) grouped.get(cls)!.length = 0;

      for (const road of prepared) {
        const spec = ROAD_STYLES[road.cls];
        if (zoom + 0.01 < spec.minZoom) continue;
        if (
          !viewport.intersects(L.latLngBounds(road.bounds[0], road.bounds[1]))
        ) {
          continue;
        }
        grouped.get(road.cls)!.push(road.coordinates);
      }

      for (const cls of ROAD_CLASSES) {
        const spec = ROAD_STYLES[cls];
        const lines = grouped.get(cls)!;
        const existing = active.get(cls);

        if (lines.length === 0) {
          if (existing) {
            existing.casing.remove();
            existing.fill.remove();
            active.delete(cls);
          }
          continue;
        }

        const { fillWeight, casingWeight } = computeWidths(spec, zoom);
        const casingColor =
          computed.getPropertyValue(spec.casingVar).trim() ||
          spec.casingFallback;
        const fillColor =
          computed.getPropertyValue(spec.fillVar).trim() || spec.fillFallback;

        const casingOptions: L.PolylineOptions = {
          pane: "maliRoadsCasing",
          renderer: casingRenderer,
          color: casingColor,
          weight: casingWeight,
          opacity: 1,
          lineCap: "round",
          lineJoin: "round",
          interactive: false,
        };
        const fillOptions: L.PolylineOptions = {
          pane: "maliRoadsFill",
          renderer: fillRenderer,
          color: fillColor,
          weight: fillWeight,
          opacity: 1,
          lineCap: "round",
          lineJoin: "round",
          interactive: false,
        };

        if (existing) {
          existing.casing.setStyle(casingOptions);
          existing.fill.setStyle(fillOptions);
          existing.casing.setLatLngs(lines);
          existing.fill.setLatLngs(lines);
        } else {
          const casing = L.polyline(lines, casingOptions).addTo(map);
          const fill = L.polyline(lines, fillOptions).addTo(map);
          active.set(cls, { casing, fill });
        }
      }
    };

    const scheduleSync = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        sync();
      });
    };

    map.on("zoomend", scheduleSync);
    map.on("moveend", scheduleSync);
    map.on("resize", scheduleSync);

    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });

    const initial = window.setTimeout(scheduleSync, 0);

    return () => {
      window.clearTimeout(initial);
      if (frame) window.cancelAnimationFrame(frame);
      map.off("zoomend", scheduleSync);
      map.off("moveend", scheduleSync);
      map.off("resize", scheduleSync);
      observer.disconnect();
      for (const layer of active.values()) {
        layer.casing.remove();
        layer.fill.remove();
      }
      active.clear();
      casingRenderer.remove();
      fillRenderer.remove();
    };
  }, [map, prepared]);

  return null;
}
