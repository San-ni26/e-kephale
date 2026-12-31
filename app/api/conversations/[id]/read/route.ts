import { NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** POST /api/conversations/[id]/read — marks the thread as read. */
export async function POST(_request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const { id } = await params;
  const result = await getPrisma().conversationParticipant.updateMany({
    where: { conversationId: id, userId: auth.user.id },
    data: { lastReadAt: new Date() },
  });

  if (result.count === 0) {
    return NextResponse.json(
      { error: "Discussion introuvable." },
      { status: 404 },
    );
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
