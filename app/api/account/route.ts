import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext, toPublicUser } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";
import {
  firstIssueMessage,
  profileUpdateSchema,
  toApiIssues,
} from "@/lib/validation";

/** PATCH /api/account — updates the signed-in user's profile. */
export async function PATCH(request: Request) {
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

  const parsed = profileUpdateSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const { name, email, phone, bio } = parsed.data;
  const prisma = getPrisma();

  const conflict = await prisma.user.findFirst({
    where: {
      id: { not: auth.user.id },
      OR: [{ email }, { phone }],
    },
    select: { email: true, phone: true },
  });

  if (conflict) {
    return NextResponse.json(
      {
        error:
          conflict.email === email
            ? "Cette adresse e-mail est déjà utilisée."
            : "Ce numéro de téléphone est déjà utilisé.",
      },
      { status: 409 },
    );
  }

  try {
    const updated = await prisma.user.update({
      where: { id: auth.user.id },
      data: {
        name,
        email,
        phone,
        ...(bio !== undefined ? { bio } : {}),
      },
    });

    await recordAudit({
      userId: auth.user.id,
      action: "account.profile_update",
      entity: "user",
      entityId: auth.user.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json(
      { user: toPublicUser(updated) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const code =
      typeof error === "object" && error && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    if (code === "P2002") {
      return NextResponse.json(
        { error: "Ces informations sont déjà utilisées par un autre compte." },
        { status: 409 },
      );
    }
    console.error("[account] profile update failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible de mettre à jour le profil." },
      { status: 500 },
    );
  }
}
