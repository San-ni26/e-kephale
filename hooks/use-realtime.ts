"use client";

import { useEffect, useRef, useState } from "react";

import {
  RESYNC_EVENT_TYPE,
  subscribeRealtime,
  type RealtimeEvent,
  type RealtimeMatcher,
} from "@/lib/realtime-client";

export type { RealtimeEvent } from "@/lib/realtime-client";

/**
 * S'abonne au flux temps réel partagé de l'onglet.
 *
 * `types` filtre les signaux qui déclenchent `handler` (ex. `["messages"]`).
 * Le handler est aussi appelé avec un événement `resync` après une
 * reconnexion : les vues peuvent ainsi se remettre à jour sans polling.
 * Passer `null` désactive l'abonnement.
 */
export function useRealtime(
  handler: (event: RealtimeEvent) => void,
  types: RealtimeMatcher | null = "*",
): void {
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  const typesKey =
    types === null ? null : types === "*" ? "*" : types.join(",");

  useEffect(() => {
    if (typesKey === null) return;
    const matcher: RealtimeMatcher =
      typesKey === "*" ? "*" : typesKey.split(",").filter(Boolean);
    return subscribeRealtime(matcher, (event) => handlerRef.current(event));
  }, [typesKey]);
}

/**
 * Retourne le dernier événement temps réel reçu (hors resync/ping).
 */
export function useRealtimeEvent(
  types: RealtimeMatcher | null = "*",
): RealtimeEvent | null {
  const [event, setEvent] = useState<RealtimeEvent | null>(null);

  useRealtime((incoming) => {
    if (incoming.type === RESYNC_EVENT_TYPE) return;
    setEvent(incoming);
  }, types);

  return event;
}
