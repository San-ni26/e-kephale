import { connection, NextResponse } from "next/server";

import { getCurrentUser, toPublicUser } from "@/lib/auth";

/** GET /api/auth/me — returns the signed-in user (never includes secrets). */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { user: toPublicUser(user) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
