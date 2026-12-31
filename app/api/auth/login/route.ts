import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { createSession, setSessionCookie, toPublicUser } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { verifyPassword } from "@/lib/security";
import {
  firstIssueMessage,
  isEmailIdentifier,
  isValidPhone,
  loginSchema,
  normalizePhone,
  toApiIssues,
} from "@/lib/validation";

/** Valid bcrypt hash used to equalize timing when an account does not exist. */
const DUMMY_PASSWORD_HASH =
  "$2b$12$OasxeHNJcXfKGpDqI3XchOmreqgUcJPiTddjQCPbygxtt6pMANRZC";

const INVALID_CREDENTIALS = "Identifiant ou mot de passe incorrect.";

/**
 * POST /api/auth/login
 * Accepts either an email address or an international phone number
 * (in the `identifier` field) plus the account password.
 */
export async function POST(request: Request) {
  const ipAddress = getClientIp(request.headers);
  const userAgent = request.headers.get("user-agent");

  const ipLimit = await rateLimit({
    key: `auth-login-ip:${ipAddress}`,
    limit: 30,
    windowSeconds: 300,
  });
  if (!ipLimit.success) {
    const retryAfter = Math.max(1, Math.ceil((ipLimit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const { identifier, password } = parsed.data;
  const byEmail = isEmailIdentifier(identifier);

  let email: string | null = null;
  let phone: string | null = null;

  if (byEmail) {
    email = identifier.toLowerCase();
  } else {
    const normalized = normalizePhone(identifier);
    if (!isValidPhone(normalized)) {
      return NextResponse.json(
        {
          error:
            "Saisissez une adresse e-mail ou un numéro de téléphone valide (format international avec indicatif, Mali : +223, ex. +223 70 00 00 01).",
        },
        { status: 400 },
      );
    }
    phone = normalized;
  }

  const identifierLimit = await rateLimit({
    key: `auth-login-id:${email ?? phone}`,
    limit: 10,
    windowSeconds: 300,
  });
  if (!identifierLimit.success) {
    const retryAfter = Math.max(
      1,
      Math.ceil((identifierLimit.reset - Date.now()) / 1000),
    );
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: byEmail ? { email: email! } : { phone: phone! },
  });

  // Always run a bcrypt comparison to keep response timing uniform.
  const passwordOk = await verifyPassword(
    password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );

  if (!user || !user.isActive || !passwordOk) {
    await recordAudit({
      userId: user?.id ?? null,
      action: "auth.login_failed",
      entity: "user",
      entityId: user?.id ?? null,
      ipAddress,
      userAgent,
      metadata: { method: byEmail ? "email" : "phone" },
    });
    return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
  }

  const session = await createSession(user.id, { ipAddress, userAgent });
  await setSessionCookie(session.token, session.expiresAt);
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await recordAudit({
    userId: user.id,
    action: "auth.login",
    entity: "user",
    entityId: user.id,
    ipAddress,
    userAgent,
    metadata: { method: byEmail ? "email" : "phone" },
  });

  return NextResponse.json(
    { user: toPublicUser(user) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
