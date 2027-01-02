import { NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { notifyReelLike } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { CATALOG_CHANNEL, publishRealtime } from "@/lib/realtime";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** POST /api/reels/[id]/like — toggles a like for the current user. */
export async function POST(_request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `reel-like:${auth.user.id}`,
    limit: 60,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json({ error: "Trop de requêtes." }, { status: 429 });
  }

  const { id } = await params;
  const prisma = getPrisma();

  const reel = await prisma.reel.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });
  if (!reel) {
    return NextResponse.json({ error: "Reel introuvable." }, { status: 404 });
  }

  const key = { reelId_userId: { reelId: id, userId: auth.user.id } };
  const existing = await prisma.reelLike.findUnique({ where: key });

  if (existing) {
    await prisma.reelLike.delete({ where: key });
  } else {
    await prisma.reelLike.upsert({
      where: key,
      create: { reelId: id, userId: auth.user.id },
      update: {},
    });

    if (reel.userId !== auth.user.id) {
      await notifyReelLike({
        reelOwnerId: reel.userId,
        likerName: auth.user.name ?? "Quelqu'un",
        likerId: auth.user.id,
        reelId: id,
      }).catch((error: Error) => {
        console.error("[reels] notification like failed:", error.message);
      });
    }
  }

  const likeCount = await prisma.reelLike.count({ where: { reelId: id } });

  await publishRealtime(CATALOG_CHANNEL, "reels");

  return NextResponse.json(
    { liked: !existing, likeCount },
    { headers: { "Cache-Control": "no-store" } },
  );
}
