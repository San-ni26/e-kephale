import { connection, NextResponse } from "next/server";

import { getPrisma } from "@/lib/prisma";
import { pingRedis } from "@/lib/redis";
import { checkS3Health } from "@/lib/s3";

async function checkDatabase(): Promise<boolean> {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    console.error("[health] database check failed:", (error as Error).message);
    return false;
  }
}

async function checkRedis(): Promise<boolean> {
  const ok = await pingRedis(1_500);
  if (!ok) console.error("[health] redis check failed: unavailable");
  return ok;
}

export async function GET() {
  // Health is always evaluated at request time (never prerendered/cached).
  await connection();

  const [database, redis, s3] = await Promise.all([
    checkDatabase(),
    checkRedis(),
    checkS3Health(),
  ]);

  const healthy = database && redis && s3;

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      services: { database, redis, s3 },
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
