"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import L from "leaflet";
import {
  LeafletContext,
  createLeafletContext,
  type LeafletContextInterface,
} from "@react-leaflet/core";

type LeafletContainer = HTMLDivElement & { _leaflet_id?: number };

export interface ActivityMapContainerProps extends L.MapOptions {
  center: [number, number];
  zoom: number;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

function isMapAlive(map: L.Map, container: LeafletContainer): boolean {
  return (
    container._leaflet_id !== undefined &&
    map.getContainer() === container &&
    Boolean(map.getPane("mapPane"))
  );
}

/**
 * Équivalent de `MapContainer` compatible avec React `<Activity>` (utilisé par
 * Next.js avec `cacheComponents`) : quand une route est masquée puis réaffichée,
 * les effets sont démontés puis rejoués sans que le DOM soit recréé. L'instance
 * Leaflet est donc conservée tant que le conteneur reste dans le document, et
 * réellement détruite quand la route est évincée du DOM.
 */
export function ActivityMapContainer({
  center,
  zoom,
  className,
  style,
  children,
  ...options
}: ActivityMapContainerProps) {
  const [initial] = useState(() => ({ center, zoom, options }));
  const containerRef = useRef<LeafletContainer | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);
  const [context, setContext] = useState<LeafletContextInterface | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map = mapRef.current;
    if (!map || !isMapAlive(map, container)) {
      map = L.map(container, initial.options);
      map.setView(initial.center, initial.zoom);
      mapRef.current = map;
      setContext(createLeafletContext(map));
    } else {
      // Réactivation après passage en Activity "hidden" : la carte existe déjà.
      const activeMap = map;
      setContext((previous) =>
        previous && previous.map === activeMap
          ? previous
          : createLeafletContext(activeMap),
      );
    }

    const frame = window.requestAnimationFrame(() => {
      const current = mapRef.current;
      if (current && container.isConnected) {
        current.invalidateSize();
      }
    });

    if (!observerRef.current) {
      const observer = new MutationObserver(() => {
        if (container.isConnected) return;
        observer.disconnect();
        observerRef.current = null;
        const current = mapRef.current;
        mapRef.current = null;
        if (current) {
          try {
            current.remove();
          } catch {
            // La carte a déjà été retirée ou son conteneur réutilisé.
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      observerRef.current = observer;
    }

    return () => window.cancelAnimationFrame(frame);
  }, [initial]);

  return (
    <div ref={containerRef} className={className} style={style}>
      {context ? (
        <LeafletContext value={context}>{children}</LeafletContext>
      ) : null}
    </div>
  );
}
