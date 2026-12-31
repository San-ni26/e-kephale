import "server-only";
import Redis, { type RedisOptions } from "ioredis";
import { getServerEnv } from "@/lib/env";

const globalForRedis = globalThis as unknown as {
  redis?: Redis;
};

function createRedisClient(): Redis {
  const env = getServerEnv();

  const options: RedisOptions = {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    connectTimeout: 10_000,
    retryStrategy(times) {
      return Math.min(times * 200, 2_000);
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

/** Closes the shared Redis connection (useful for scripts and tests). */
export async function closeRedis(): Promise<void> {
  if (globalForRedis.redis) {
    await globalForRedis.redis.quit();
    globalForRedis.redis = undefined;
  }
}
