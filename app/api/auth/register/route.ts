import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { createSession, setSessionCookie, toPublicUser } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/security";
import {
  firstIssueMessage,
  registerSchema,
  toApiIssues,
} from "@/lib/validation";

/**
 * POST /api/auth/register
 * Creates an account. Email AND an international phone number are required;
 * both can then be used to sign in with the password.
 */
export async function POST(request: Request) {
  const ipAddress = getClientIp(request.headers);
  const limit = await rateLimit({
    key: `auth-register:${ipAddress}`,
    limit: 10,
    windowSeconds: 600,
  });

  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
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

  const parsed = registerSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const { name, email, phone, password } = parsed.data;
  const prisma = getPrisma();

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { phone }] },
    select: { email: true, phone: true },
  });

  if (existing) {
    const error =
      existing.email === email
        ? "Un compte existe déjà avec cette adresse e-mail."
        : "Un compte existe déjà avec ce numéro de téléphone.";
    return NextResponse.json({ error }, { status: 409 });
  }

  try {
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { name, email, phone, passwordHash },
    });

    const session = await createSession(user.id, {
      ipAddress,
      userAgent: request.headers.get("user-agent"),
    });
    await setSessionCookie(session.token, session.expiresAt);

    await recordAudit({
      userId: user.id,
      action: "auth.register",
      entity: "user",
      entityId: user.id,
      ipAddress,
      userAgent: request.headers.get("user-agent"),
      metadata: { method: "email+phone" },
    });

    return NextResponse.json(
      { user: toPublicUser(user) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const code =
      typeof error === "object" && error && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    if (code === "P2002") {
      return NextResponse.json(
        { error: "Un compte existe déjà avec ces informations." },
        { status: 409 },
      );
    }
    console.error("[auth/register] failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de créer le compte pour le moment." },
      { status: 500 },
    );
  }
}
