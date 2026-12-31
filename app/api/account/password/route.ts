import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";
import { hashPassword, hashToken, verifyPassword } from "@/lib/security";
import {
  changePasswordSchema,
  firstIssueMessage,
  toApiIssues,
} from "@/lib/validation";

/** POST /api/account/password — changes password and revokes other sessions. */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = changePasswordSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const { currentPassword, newPassword } = parsed.data;
  const valid = await verifyPassword(currentPassword, auth.user.passwordHash);
  if (!valid) {
    return NextResponse.json(
      { error: "Mot de passe actuel incorrect." },
      { status: 400 },
    );
  }

  const prisma = getPrisma();
  const passwordHash = await hashPassword(newPassword);
  const currentTokenHash = hashToken(auth.token);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: auth.user.id },
      data: { passwordHash },
    }),
    prisma.session.updateMany({
      where: {
        userId: auth.user.id,
        revokedAt: null,
        tokenHash: { not: currentTokenHash },
      },
      data: { revokedAt: new Date() },
    }),
  ]);

  await recordAudit({
    userId: auth.user.id,
    action: "account.password_change",
    entity: "user",
    entityId: auth.user.id,
    ipAddress: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
  });

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
