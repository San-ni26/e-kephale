"use client";

import { useEffect, useRef, useState } from "react";

export interface RealtimeEvent {
  type: string;
  at: number;
}

/**
 * Hook qui retourne le dernier événement temps réel reçu.
 */
export function useRealtimeEvent(): RealtimeEvent | null {
  const [event, setEvent] = useState<RealtimeEvent | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      return;
    }

    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let retryDelay = 60_000;

    const disconnect = () => {
      source?.close();
      source = null;
    };

    const scheduleReconnect = (delay: number) => {
      if (disposed || reconnectTimer !== null) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed || source || document.visibilityState === "hidden") return;
      source = new EventSource("/api/realtime");

      source.onmessage = (messageEvent) => {
        try {
          const payload = JSON.parse(messageEvent.data) as RealtimeEvent;
          if (payload.type === "unavailable") {
            disconnect();
            scheduleReconnect(retryDelay);
            return;
          }
          if (payload.type === "connected") {
            retryDelay = 60_000;
            return;
          }
          setEvent(payload);
        } catch {
          // Message non JSON : on ignore.
        }
      };

      source.onerror = () => {
        if (!source) return;
        if (source.readyState !== EventSource.CLOSED) return;
        disconnect();
        scheduleReconnect(15_000);
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        retryDelay = 60_000;
        connect();
      } else {
        disconnect();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      disconnect();
    };
  }, []);

  return event;
}

/**
 * S'abonne au flux SSE `/api/realtime` (signaux d'invalidation ciblés).
 * Les événements sont regroupés sur 300 ms pour éviter les rechargements en
 * rafale. Si Redis est indisponible, le serveur répond `unavailable` et le
 * client espace ses tentatives (60 s). Le flux est fermé quand l'onglet passe
 * en arrière-plan pour économiser batterie et données, puis rouvert au retour.
 */
export function useRealtime(onEvent: () => void): void {
  const callbackRef = useRef(onEvent);

  useEffect(() => {
    callbackRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      return;
    }

    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let debounceTimer: number | null = null;
    let disposed = false;
    let retryDelay = 60_000;

    const trigger = () => {
      if (disposed) return;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!disposed) callbackRef.current();
      }, 300);
    };

    const scheduleReconnect = (delay: number) => {
      if (disposed || reconnectTimer !== null) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const disconnect = () => {
      source?.close();
      source = null;
    };

    const connect = () => {
      if (disposed || source || document.visibilityState === "hidden") return;
      source = new EventSource("/api/realtime");

      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as { type?: string };
          if (payload.type === "unavailable") {
            // Flux indisponible côté serveur : inutile de se réabonner tout de suite.
            disconnect();
            scheduleReconnect(retryDelay);
            return;
          }
          if (payload.type === "connected") {
            retryDelay = 60_000;
            return;
          }
        } catch {
          // Message non JSON : on recharge par prudence.
        }
        trigger();
      };

      source.onerror = () => {
        if (!source) return;
        if (source.readyState !== EventSource.CLOSED) return;
        disconnect();
        scheduleReconnect(15_000);
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        retryDelay = 60_000;
        connect();
        trigger();
      } else {
        disconnect();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      disconnect();
    };
  }, []);
}
