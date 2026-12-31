import "server-only";
import { getRedis } from "@/lib/redis";

export interface RateLimitOptions {
  /** Unique bucket key, e.g. `login:${ip}`. */
  key: string;
  /** Maximum number of requests allowed inside the window. */
  limit?: number;
  /** Window duration in seconds. */
  windowSeconds?: number;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

/**
 * Sliding-window rate limiter backed by Redis (atomic Lua script).
 * Fails open with an error log if Redis is unreachable so that a Redis
 * outage does not take down the whole application.
 */
export async function rateLimit({
  key,
  limit = 60,
  windowSeconds = 60,
}: RateLimitOptions): Promise<RateLimitResult> {
  const windowMs = windowSeconds * 1000;
  const now = Date.now();
  const redisKey = `ratelimit:${key}`;
  const member = `${now}:${Math.random().toString(36).slice(2)}`;

  const script = `
    local key = KEYS[1]
    local now = tonumber(ARGV[1])
    local window = tonumber(ARGV[2])
    local limit = tonumber(ARGV[3])
    local member = ARGV[4]
    redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
    local count = redis.call('ZCARD', key)
    if count >= limit then
      local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
      local reset = now + window
      if oldest[2] then
        reset = tonumber(oldest[2]) + window
      end
      return {0, count, reset}
    end
    redis.call('ZADD', key, now, member)
    redis.call('PEXPIRE', key, window)
    return {1, count + 1, now + window}
  `;

  try {
    const result = (await getRedis().eval(
      script,
      1,
      redisKey,
      String(now),
      String(windowMs),
      String(limit),
      member,
    )) as [number, number, number];

    const success = Number(result[0]) === 1;
    const count = Number(result[1]);
    const reset = Number(result[2]);

    return {
      success,
      limit,
      remaining: Math.max(0, limit - count),
      reset,
    };
  } catch (error) {
    console.error("[rate-limit] Redis unavailable, failing open:", (error as Error).message);
    return {
      success: true,
      limit,
      remaining: limit,
      reset: now + windowMs,
    };
  }
}

/** Extracts a best-effort client IP from proxy headers. */
export function getClientIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]!.trim();
  }
  return headers.get("x-real-ip") ?? headers.get("cf-connecting-ip") ?? "unknown";
}
