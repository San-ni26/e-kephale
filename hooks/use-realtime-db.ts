"use client";

import { useEffect, useRef, useState, useCallback } from "react";

export interface RealtimeDBEvent {
  type: "connected" | "notification" | "message" | "order" | "reel" | "profile" | "ping";
  data?: any;
  timestamp: number;
}

export type RealtimeDBListener = (event: RealtimeDBEvent) => void;

/**
 * Hook pour la connexion temps réel avec PostgreSQL LISTEN/NOTIFY.
 * Plus performant que SSE car reçoit les mises à jour directement de la base de données.
 * 
 * Usage:
 * ```tsx
 * const { connected, subscribe } = useRealtimeDB();
 * 
 * useEffect(() => {
 *   const unsubscribe = subscribe((event) => {
 *     if (event.type === 'notification') {
 *       // Nouvelle notification reçue
 *       refreshNotifications();
 *     }
 *   });
 *   return unsubscribe;
 * }, []);
 * ```
 */
export function useRealtimeDB() {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<RealtimeDBEvent | null>(null);
  const listenersRef = useRef<Set<RealtimeDBListener>>(new Set());
  const sourceRef = useRef<EventSource | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttempts = useRef(0);

  const connect = useCallback(() => {
    // Éviter les connexions multiples
    if (sourceRef.current) return;

    const source = new EventSource("/api/ws");
    sourceRef.current = source;

    source.onopen = () => {
      setConnected(true);
      reconnectAttempts.current = 0;
      console.log("[RealtimeDB] Connected");
    };

    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as RealtimeDBEvent;
        setLastEvent(data);

        // Notifier tous les listeners
        listenersRef.current.forEach((listener) => {
          try {
            listener(data);
          } catch (error) {
            console.error("[RealtimeDB] Listener error:", error);
          }
        });

        // Log pour debug
        if (data.type !== "ping") {
          console.log("[RealtimeDB] Event:", data);
        }
      } catch (error) {
        console.error("[RealtimeDB] Failed to parse message:", error);
      }
    };

    source.onerror = () => {
      console.error("[RealtimeDB] Connection error");
      setConnected(false);
      
      // Fermer et tenter de reconnecter
      source.close();
      sourceRef.current = null;

      // Reconnexion avec backoff exponentiel
      if (reconnectTimerRef.current) return;
      
      reconnectAttempts.current++;
      const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000);
      
      console.log(`[RealtimeDB] Reconnecting in ${delay}ms...`);
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        connect();
      }, delay);
    };
  }, []);

  const disconnect = useCallback(() => {
    if (sourceRef.current) {
      sourceRef.current.close();
      sourceRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    setConnected(false);
  }, []);

  const subscribe = useCallback((listener: RealtimeDBListener) => {
    listenersRef.current.add(listener);
    
    // Retourner une fonction de désabonnement
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  // Connexion au montage
  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);

  // Gérer la visibilité (pause/resume)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Page cachée, garder la connexion mais réduire l'activité
        console.log("[RealtimeDB] Page hidden, connection maintained");
      } else {
        // Page visible, s'assurer que la connexion est active
        if (!sourceRef.current) {
          connect();
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [connect]);

  return {
    connected,
    lastEvent,
    subscribe,
    disconnect,
  };
}

/**
 * Hook simplifié pour écouter un type d'événement spécifique.
 */
export function useRealtimeDBEvent(
  eventType: RealtimeDBEvent["type"],
  callback: (data: any) => void,
  deps: React.DependencyList = []
) {
  const { subscribe } = useRealtimeDB();

  useEffect(() => {
    const unsubscribe = subscribe((event) => {
      if (event.type === eventType && event.data) {
        callback(event.data);
      }
    });

    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventType, subscribe, ...deps]);
}

/**
 * Hook pour réagir aux notifications en temps réel.
 */
export function useRealtimeNotifications(onNotification: () => void) {
  useRealtimeDBEvent("notification", onNotification, [onNotification]);
}

/**
 * Hook pour réagir aux messages en temps réel.
 */
export function useRealtimeMessages(onMessage: () => void) {
  useRealtimeDBEvent("message", onMessage, [onMessage]);
}

/**
 * Hook pour réagir aux commandes en temps réel.
 */
export function useRealtimeOrders(onOrder: () => void) {
  useRealtimeDBEvent("order", onOrder, [onOrder]);
}

/**
 * Hook pour réagir aux reels en temps réel.
 */
export function useRealtimeReels(onReel: () => void) {
  useRealtimeDBEvent("reel", onReel, [onReel]);
}
