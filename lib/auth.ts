import "server-only";
import { cookies } from "next/headers";
import { getPrisma } from "@/lib/prisma";
import { generateToken, hashToken } from "@/lib/security";
import { userProfileImageUrl } from "@/lib/user-images";

export const SESSION_COOKIE_NAME = "ekephale_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface SessionMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface CreatedSession {
  token: string;
  expiresAt: Date;
}

export async function createSession(
  userId: string,
  meta: SessionMeta = {},
): Promise<CreatedSession> {
  const token = generateToken(32);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await getPrisma().session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    },
  });

  return { token, expiresAt };
}

export async function getSessionUser(token: string) {
  const tokenHash = hashToken(token);
  const session = await getPrisma().session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (!session.user.isActive) return null;

  return session.user;
}

export async function revokeSession(token: string): Promise<void> {
  const tokenHash = hashToken(token);
  await getPrisma().session.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await getPrisma().session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function setSessionCookie(
  token: string,
  expiresAt: Date,
): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/** Data-access helper: returns the raw session token or null. */
export async function getSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value ?? null;
}

/** Data-access helper: returns the authenticated user or null. */
export async function getCurrentUser() {
  const token = await getSessionToken();
  if (!token) return null;
  return getSessionUser(token);
}

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;

export interface AuthContext {
  user: SessionUser;
  token: string;
}

/** Returns both the authenticated user and the raw session token. */
export async function getAuthContext(): Promise<AuthContext | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const user = await getSessionUser(token);
  if (!user) return null;
  return { user, token };
}

export interface PublicUser {
  id: string;
  name: string | null;
  email: string;
  phone: string;
  role: SessionUser["role"];
  bio: string | null;
  profileImageUrl: string | null;
  createdAt: Date;
}

/** Strips sensitive fields (password hash, etc.) before sending a user to clients. */
export function toPublicUser(user: {
  id: string;
  name: string | null;
  email: string;
  phone: string;
  role: SessionUser["role"];
  bio?: string | null;
  profileImageKey?: string | null;
  createdAt: Date;
}): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    bio: user.bio ?? null,
    profileImageUrl: userProfileImageUrl(user),
    createdAt: user.createdAt,
  };
}
