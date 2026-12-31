import { connection, NextResponse } from "next/server";

import { getPrisma } from "@/lib/prisma";
import { getRedis } from "@/lib/redis";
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
  try {
    const pong = await getRedis().ping();
    return pong === "PONG";
  } catch (error) {
    console.error("[health] redis check failed:", (error as Error).message);
    return false;
  }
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
