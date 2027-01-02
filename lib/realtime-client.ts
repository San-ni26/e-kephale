"use client";

/**
 * Client temps réel unique par onglet.
 *
 * Un seul `EventSource` est ouvert vers `/api/realtime` (Redis Pub/Sub) et
 * partagé par tous les composants de l'application. Les événements reçus sont
 * de simples signaux d'invalidation `{ type, at }` ; chaque abonné filtre les
 * types qui le concernent. Le flux reste ouvert quand l'onglet passe en
 * arrière-plan (comme une messagerie) et se reconnecte automatiquement avec un
 * backoff exponentiel + jitter. Un événement synthétique `resync` est émis
 * après une reconnexion (ou un retour au premier plan après une longue pause)
 * pour que les vues se remettent à jour sans rechargement.
 */

export interface RealtimeEvent {
  type: string;
  at: number;
}

export type RealtimeStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "unavailable"
  | "reconnecting";

export type RealtimeMatcher = readonly string[] | "*";

type RealtimeHandler = (event: RealtimeEvent) => void;

interface Subscription {
  matcher: RealtimeMatcher;
  handler: RealtimeHandler;
}

/** Types techniques du flux : ils ne déclenchent jamais de revalidation. */
const INTERNAL_EVENTS = new Set(["connected", "unavailable", "ping", "resync"]);
export const RESYNC_EVENT_TYPE = "resync";

const HEARTBEAT_TIMEOUT_MS = 75_000;
const WATCHDOG_INTERVAL_MS = 15_000;
const FLUSH_DELAY_MS = 120;
const UNAVAILABLE_RETRY_MS = 30_000;
const ERROR_RETRY_BASE_MS = 1_000;
const ERROR_RETRY_MAX_MS = 30_000;
const LONG_HIDDEN_MS = 60_000;

const subscriptions = new Set<Subscription>();
const eventTimes = new Map<string, number>();

let source: EventSource | null = null;
let running = false;
let status: RealtimeStatus = "idle";
let reconnectAttempt = 0;
let hasConnectedOnce = false;
let reconnectTimer: number | null = null;
let watchdogTimer: number | null = null;
let flushTimer: number | null = null;
let lastActivityAt = 0;
let lastResyncAt = 0;
let hiddenAt: number | null = null;
let pendingEvents: RealtimeEvent[] = [];
let listenersAttached = false;

function isBrowserSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    typeof EventSource !== "undefined"
  );
}

function setStatus(next: RealtimeStatus): void {
  status = next;
}

function matches(matcher: RealtimeMatcher, type: string): boolean {
  if (matcher === "*") return true;
  return matcher.includes(type);
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function closeSource(): void {
  if (!source) return;
  const current = source;
  source = null;
  current.onopen = null;
  current.onmessage = null;
  current.onerror = null;
  current.close();
}

function backoffDelay(attempt: number): number {
  const exponential = Math.min(
    ERROR_RETRY_BASE_MS * 2 ** Math.max(0, Math.min(attempt - 1, 5)),
    ERROR_RETRY_MAX_MS,
  );
  // Jitter ±20 % pour éviter que plusieurs onglets se reconnectent ensemble.
  const jitter = exponential * 0.2 * (Math.random() * 2 - 1);
  return Math.max(500, Math.round(exponential + jitter));
}

function scheduleReconnect(delay: number): void {
  if (!running || source || reconnectTimer !== null) return;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

function emitResync(): void {
  lastResyncAt = Date.now();
  const batch: RealtimeEvent[] = [
    { type: RESYNC_EVENT_TYPE, at: lastResyncAt },
  ];
  deliver(batch);
}

function deliver(batch: RealtimeEvent[]): void {
  for (const subscription of Array.from(subscriptions)) {
    let matched: RealtimeEvent | null = null;
    for (const event of batch) {
      if (
        event.type === RESYNC_EVENT_TYPE ||
        matches(subscription.matcher, event.type)
      ) {
        matched = event;
      }
    }
    if (!matched) continue;
    try {
      subscription.handler(matched);
    } catch (error) {
      console.error("[realtime] handler error:", error);
    }
  }
}

function flushPending(): void {
  flushTimer = null;
  if (pendingEvents.length === 0) return;
  const batch = pendingEvents;
  pendingEvents = [];
  deliver(batch);
}

function queueEvent(type: string, at: number): void {
  const event: RealtimeEvent = { type, at };
  // L'horodatage est enregistré immédiatement (même si le flush est différé)
  // pour que les pages puissent détecter un événement manqué en arrière-plan.
  eventTimes.set(type, at);
  pendingEvents.push(event);
  if (flushTimer !== null) return;
  flushTimer = window.setTimeout(flushPending, FLUSH_DELAY_MS);
}

function connect(): void {
  if (!running || !isBrowserSupported() || source) return;
  clearReconnectTimer();
  setStatus(
    reconnectAttempt > 0 || hasConnectedOnce ? "reconnecting" : "connecting",
  );
  lastActivityAt = Date.now();

  const es = new EventSource("/api/realtime");
  source = es;

  es.onopen = () => {
    if (source !== es) return;
    lastActivityAt = Date.now();
  };

  es.onmessage = (messageEvent) => {
    if (source !== es) return;
    lastActivityAt = Date.now();

    let payload: unknown;
    try {
      payload = JSON.parse(messageEvent.data);
    } catch {
      return;
    }
    if (!payload || typeof payload !== "object") return;
    const typed = payload as { type?: unknown; at?: unknown };
    if (typeof typed.type !== "string" || typed.type.length === 0) return;
    const type = typed.type;
    const at =
      typeof typed.at === "number" && Number.isFinite(typed.at)
        ? typed.at
        : Date.now();

    if (type === "ping") return;

    if (type === "connected") {
      const resumed = hasConnectedOnce;
      hasConnectedOnce = true;
      reconnectAttempt = 0;
      setStatus("connected");
      // Toute (re)connexion marque un point de synchronisation : les pages
      // dont le cache est antérieur devront se revalider à leur retour.
      lastResyncAt = Date.now();
      if (resumed) {
        const resyncAt = lastResyncAt;
        deliver([{ type: RESYNC_EVENT_TYPE, at: resyncAt }]);
      }
      return;
    }

    if (type === "unavailable") {
      closeSource();
      setStatus("unavailable");
      scheduleReconnect(
        UNAVAILABLE_RETRY_MS + Math.round(UNAVAILABLE_RETRY_MS * 0.1 * Math.random()),
      );
      return;
    }

    if (INTERNAL_EVENTS.has(type)) return;
    queueEvent(type, at);
  };

  es.onerror = () => {
    if (source !== es) return;
    closeSource();
    reconnectAttempt += 1;
    setStatus("reconnecting");
    scheduleReconnect(backoffDelay(reconnectAttempt));
  };
}

function handleOnline(): void {
  if (!running) return;
  if (source) {
    if (status === "connected") emitResync();
    return;
  }
  reconnectAttempt = 0;
  clearReconnectTimer();
  connect();
}

function handleVisibilityChange(): void {
  if (!isBrowserSupported()) return;
  if (document.visibilityState === "hidden") {
    hiddenAt = Date.now();
    return;
  }
  const hiddenFor = hiddenAt === null ? 0 : Date.now() - hiddenAt;
  hiddenAt = null;
  if (!running) return;

  if (!source) {
    reconnectAttempt = 0;
    clearReconnectTimer();
    connect();
    return;
  }
  if (status === "connected" && hiddenFor > LONG_HIDDEN_MS) {
    emitResync();
  }
}

function attachListeners(): void {
  if (listenersAttached || !isBrowserSupported()) return;
  listenersAttached = true;
  window.addEventListener("online", handleOnline);
  document.addEventListener("visibilitychange", handleVisibilityChange);
}

function startWatchdog(): void {
  if (watchdogTimer !== null || !isBrowserSupported()) return;
  watchdogTimer = window.setInterval(() => {
    if (!running || !source) return;
    if (Date.now() - lastActivityAt > HEARTBEAT_TIMEOUT_MS) {
      // Plus aucun signe de vie du serveur (ping attendu toutes les 25 s) ou
      // ouverture bloquée : on coupe et on rouvre immédiatement.
      closeSource();
      reconnectAttempt += 1;
      setStatus("reconnecting");
      connect();
    }
  }, WATCHDOG_INTERVAL_MS);
}

/** Ouvre le flux partagé (idempotent). Appelé par AppShell une fois connecté. */
export function startRealtime(): void {
  if (!isBrowserSupported()) return;
  running = true;
  attachListeners();
  startWatchdog();
  if (!source) connect();
}

/** Ferme le flux partagé (déconnexion). */
export function stopRealtime(): void {
  running = false;
  clearReconnectTimer();
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  pendingEvents = [];
  if (watchdogTimer !== null) {
    window.clearInterval(watchdogTimer);
    watchdogTimer = null;
  }
  closeSource();
  hasConnectedOnce = false;
  reconnectAttempt = 0;
  lastActivityAt = 0;
  lastResyncAt = 0;
  eventTimes.clear();
  setStatus("idle");
}

export function getRealtimeStatus(): RealtimeStatus {
  return status;
}

export function isRealtimeConnected(): boolean {
  return status === "connected";
}

/**
 * S'abonne aux signaux correspondant à `matcher`.
 * Retourne une fonction de désabonnement. Le flux est démarré automatiquement
 * si un composant s'abonne avant l'effet d'AppShell.
 */
export function subscribeRealtime(
  matcher: RealtimeMatcher,
  handler: RealtimeHandler,
): () => void {
  if (!running) startRealtime();
  const subscription: Subscription = { matcher, handler };
  subscriptions.add(subscription);
  return () => {
    subscriptions.delete(subscription);
  };
}

/** Vrai si un événement (ou une resynchronisation) a eu lieu après `sinceMs`. */
export function hasRealtimeEventSince(
  matcher: RealtimeMatcher,
  sinceMs: number,
): boolean {
  if (lastResyncAt > sinceMs) return true;
  if (matcher === "*") {
    for (const at of eventTimes.values()) {
      if (at > sinceMs) return true;
    }
    return false;
  }
  for (const type of matcher) {
    if ((eventTimes.get(type) ?? 0) > sinceMs) return true;
  }
  return false;
}
