import "server-only";
import Redis, { type RedisOptions } from "ioredis";
import { getServerEnv } from "@/lib/env";

const globalForRedis = globalThis as unknown as {
  redis?: Redis;
};

function createRedisClient(): Redis {
  const env = getServerEnv();

  const options: RedisOptions = {
    // Redis est un accélérateur facultatif : quand il est absent, les commandes
    // doivent échouer immédiatement (repli mémoire / SSE indisponible) au lieu
    // de mettre les requêtes en file d'attente pendant plusieurs secondes.
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    enableReadyCheck: true,
    connectTimeout: 2_000,
    retryStrategy(times) {
      // Backoff progressif plafonné à 30 s pour ne pas marteler le socket.
      return Math.min(1_000 * 2 ** Math.min(times - 1, 5), 30_000);
    },
    ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
    ...(env.REDIS_TLS
      ? { tls: { servername: env.REDIS_HOST } }
      : {}),
  };

  const client = env.REDIS_URL
    ? new Redis(env.REDIS_URL, options)
    : new Redis({
        host: env.REDIS_HOST,
        port: env.REDIS_PORT,
        ...options,
      });

  client.on("error", (error) => {
    // Avoid crashing the process on transient Redis failures.
    console.error("[redis] connection error:", error.message);
  });

  return client;
}

/** Returns the shared Redis client, creating it on first use. */
export function getRedis(): Redis {
  if (!globalForRedis.redis) {
    globalForRedis.redis = createRedisClient();
  }
  return globalForRedis.redis;
}

/** Vrai uniquement si la connexion Redis est prête (aucun aller-retour réseau). */
export function isRedisReady(): boolean {
  return globalForRedis.redis?.status === "ready";
}

/** Ping borné dans le temps, utilisé par /api/health et le flux SSE. */
export async function pingRedis(timeoutMs = 1_500): Promise<boolean> {
  const client = getRedis();
  if (client.status !== "ready") return false;

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const pong = await Promise.race([
      client.ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
    return pong === "PONG";
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Closes the shared Redis connection (useful for scripts and tests). */
export async function closeRedis(): Promise<void> {
  if (globalForRedis.redis) {
    await globalForRedis.redis.quit();
    globalForRedis.redis = undefined;
  }
}
