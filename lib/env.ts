import "server-only";
import { z } from "zod";

const booleanish = (defaultValue: boolean) =>
  z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((value) =>
      value === undefined ? defaultValue : value === "true" || value === "1",
    );

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_NAME: z.string().min(1).default("e-Kephale"),
  APP_URL: z.string().url().default("http://localhost:3000"),

  // PostgreSQL (Prisma)
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  // Redis
  REDIS_URL: z.string().url().optional(),
  REDIS_HOST: z.string().min(1).default("127.0.0.1"),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().min(1).optional(),
  REDIS_TLS: booleanish(false),

  // S3 / MinIO
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(1).default("e-kephale"),
  S3_FORCE_PATH_STYLE: booleanish(true),

  // Sessions
  SESSION_SECRET: z.string().min(32).optional(),

  // Routage OSRM (proxy serveur, sans clé)
  OSRM_BASE_URL: z.string().url().default("https://router.project-osrm.org"),
  OSRM_TIMEOUT_MS: z.coerce.number().int().min(500).max(15000).default(5000),

  // Web Push Notifications (VAPID)
  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  VAPID_SUBJECT: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | null = null;

/**
 * Lazily validate and cache server-side environment variables.
 * Kept lazy so `next build` does not fail on pages that never touch infra.
 */
export function getServerEnv(): ServerEnv {
  if (cached) return cached;

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment variables -> ${issues}`);
  }

  cached = parsed.data;
  return cached;
}

export const publicEnv = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? "e-Kephale",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  s3Endpoint: process.env.NEXT_PUBLIC_S3_ENDPOINT,
} as const;
