/**
 * Système de temps réel PostgreSQL avec LISTEN/NOTIFY.
 * Maintient une connexion permanente pour des mises à jour instantanées.
 */

import "server-only";
import { EventEmitter } from "events";
import pg from "pg";
import { getServerEnv } from "./env";

const { Client } = pg;

interface RealtimeEvent {
  channel: string;
  payload: Record<string, unknown>;
  timestamp: number;
}

class PostgresRealtime extends EventEmitter {
  private client: pg.Client | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 1000; // Start with 1 second
  private channels = new Set<string>();
  private isConnecting = false;

  constructor() {
    super();
    this.setMaxListeners(100); // Support many listeners
  }

  /**
   * Initialise et maintient la connexion PostgreSQL.
   */
  async connect(): Promise<void> {
    if (this.client || this.isConnecting) return;

    this.isConnecting = true;
    const { DATABASE_URL } = getServerEnv();

    try {
      this.client = new Client({
        connectionString: DATABASE_URL,
        // Garder la connexion active
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
      });

      // Gestion des erreurs de connexion
      this.client.on("error", (error) => {
        console.error("[PG Realtime] Connection error:", error.message);
        this.handleDisconnect();
      });

      this.client.on("end", () => {
        console.log("[PG Realtime] Connection ended");
        this.handleDisconnect();
      });

      // Écouter les notifications
      this.client.on("notification", (msg) => {
        if (!msg.channel || !msg.payload) return;

        try {
          const payload = JSON.parse(msg.payload);
          const event: RealtimeEvent = {
            channel: msg.channel,
            payload,
            timestamp: Date.now(),
          };

          // Émettre l'événement
          this.emit("notification", event);
          this.emit(`channel:${msg.channel}`, event);

          console.log(`[PG Realtime] Notification on ${msg.channel}:`, payload);
        } catch (error) {
          console.error("[PG Realtime] Failed to parse notification:", error);
        }
      });

      await this.client.connect();
      console.log("[PG Realtime] Connected successfully");

      // Réabonner aux canaux
      for (const channel of this.channels) {
        await this.subscribeChannel(channel);
      }

      this.reconnectAttempts = 0;
      this.reconnectDelay = 1000;
      this.isConnecting = false;
    } catch (error) {
      console.error("[PG Realtime] Failed to connect:", error);
      this.isConnecting = false;
      this.scheduleReconnect();
    }
  }

  /**
   * Gère la déconnexion et tente de se reconnecter.
   */
  private handleDisconnect(): void {
    if (this.client) {
      this.client.removeAllListeners();
      this.client = null;
    }
    this.scheduleReconnect();
  }

  /**
   * Planifie une reconnexion avec backoff exponentiel.
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error(
        "[PG Realtime] Max reconnect attempts reached. Stopping."
      );
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(
      this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
      30000 // Max 30 seconds
    );

    console.log(
      `[PG Realtime] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  /**
   * S'abonne à un canal PostgreSQL.
   */
  async subscribe(channel: string): Promise<void> {
    this.channels.add(channel);

    if (!this.client) {
      await this.connect();
      return;
    }

    await this.subscribeChannel(channel);
  }

  /**
   * Exécute la commande LISTEN sur un canal.
   */
  private async subscribeChannel(channel: string): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.query(`LISTEN "${channel}"`);
      console.log(`[PG Realtime] Listening to channel: ${channel}`);
    } catch (error) {
      console.error(`[PG Realtime] Failed to subscribe to ${channel}:`, error);
    }
  }

  /**
   * Se désabonne d'un canal.
   */
  async unsubscribe(channel: string): Promise<void> {
    this.channels.delete(channel);

    if (!this.client) return;

    try {
      await this.client.query(`UNLISTEN "${channel}"`);
      console.log(`[PG Realtime] Stopped listening to: ${channel}`);
    } catch (error) {
      console.error(`[PG Realtime] Failed to unsubscribe from ${channel}:`, error);
    }
  }

  /**
   * Publie une notification sur un canal.
   */
  async notify(channel: string, payload: Record<string, unknown>): Promise<void> {
    if (!this.client) {
      await this.connect();
    }

    if (!this.client) {
      console.warn("[PG Realtime] Cannot notify, no connection");
      return;
    }

    try {
      const payloadStr = JSON.stringify(payload);
      await this.client.query("SELECT pg_notify($1, $2)", [channel, payloadStr]);
      console.log(`[PG Realtime] Notified channel ${channel}:`, payload);
    } catch (error) {
      console.error(`[PG Realtime] Failed to notify ${channel}:`, error);
    }
  }

  /**
   * Ferme la connexion proprement.
   */
  async disconnect(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.client) {
      try {
        await this.client.end();
      } catch (error) {
        console.error("[PG Realtime] Error during disconnect:", error);
      }
      this.client = null;
    }

    this.channels.clear();
    this.removeAllListeners();
  }

  /**
   * Vérifie si la connexion est active.
   */
  isConnected(): boolean {
    return this.client !== null;
  }

  /**
   * Statistiques de connexion.
   */
  getStats(): {
    connected: boolean;
    channels: string[];
    reconnectAttempts: number;
  } {
    return {
      connected: this.isConnected(),
      channels: Array.from(this.channels),
      reconnectAttempts: this.reconnectAttempts,
    };
  }
}

// Instance singleton
let pgRealtime: PostgresRealtime | null = null;

export function getPostgresRealtime(): PostgresRealtime {
  if (!pgRealtime) {
    pgRealtime = new PostgresRealtime();
    // Connecter au démarrage
    void pgRealtime.connect();
  }
  return pgRealtime;
}

/**
 * Canaux de notification disponibles.
 */
export const REALTIME_CHANNELS = {
  NOTIFICATIONS: "notifications_channel",
  MESSAGES: "messages_channel",
  ORDERS: "orders_channel",
  REELS: "reels_channel",
  USERS: "users_channel",
} as const;

// Initialiser au chargement du module
if (process.env.NODE_ENV !== "test") {
  const rt = getPostgresRealtime();
  
  // S'abonner aux canaux principaux
  void rt.subscribe(REALTIME_CHANNELS.NOTIFICATIONS);
  void rt.subscribe(REALTIME_CHANNELS.MESSAGES);
  void rt.subscribe(REALTIME_CHANNELS.ORDERS);
  void rt.subscribe(REALTIME_CHANNELS.REELS);
  
  // Cleanup à l'arrêt
  process.on("SIGTERM", () => void rt.disconnect());
  process.on("SIGINT", () => void rt.disconnect());
}
