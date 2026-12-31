import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import {
  clearSessionCookie,
  getSessionToken,
  getSessionUser,
  revokeSession,
} from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limit";

/** POST /api/auth/logout — revokes the current session and clears the cookie. */
export async function POST(request: Request) {
  const token = await getSessionToken();
  const user = token ? await getSessionUser(token) : null;

  if (token) {
    await revokeSession(token);
  }
  await clearSessionCookie();

  if (user) {
    await recordAudit({
      userId: user.id,
      action: "auth.logout",
      entity: "user",
      entityId: user.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
