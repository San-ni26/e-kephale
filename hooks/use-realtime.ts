"use client";

import { useEffect, useRef } from "react";

/**
 * S'abonne au flux SSE `/api/realtime` (signaux d'invalidation ciblés).
 * Les événements sont regroupés sur 300 ms pour éviter les rechargements en
 * rafale ; les pages conservent un polling espacé en repli si le flux tombe.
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

    const trigger = () => {
      if (disposed) return;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!disposed) callbackRef.current();
      }, 300);
    };

    const connect = () => {
      if (disposed) return;
      source = new EventSource("/api/realtime");

      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as { type?: string };
          if (payload.type === "connected" || payload.type === "unavailable") {
            return;
          }
        } catch {
          // Message non JSON : on recharge par prudence.
        }
        trigger();
      };

      source.onerror = () => {
        if (!source || source.readyState !== EventSource.CLOSED) return;
        source.close();
        source = null;
        if (!disposed && reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 15_000);
        }
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") trigger();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      source?.close();
    };
  }, []);
}
