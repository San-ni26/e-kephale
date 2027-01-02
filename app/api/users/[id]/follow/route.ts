import { NextResponse } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { notifyNewFollower } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { publishRealtime, userChannel } from "@/lib/realtime";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** POST /api/users/[id]/follow — suit ou ne suit plus un utilisateur. */
export async function POST(_request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `user-follow:${auth.user.id}`,
    limit: 60,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json({ error: "Trop de requêtes." }, { status: 429 });
  }

  const { id } = await params;
  if (id === auth.user.id) {
    return NextResponse.json(
      { error: "Vous ne pouvez pas vous abonner à vous-même." },
      { status: 400 },
    );
  }

  const prisma = getPrisma();
  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, isActive: true },
  });
  if (!target || !target.isActive) {
    return NextResponse.json(
      { error: "Utilisateur introuvable." },
      { status: 404 },
    );
  }

  const key = { followerId_followingId: { followerId: auth.user.id, followingId: id } };
  const existing = await prisma.follow.findUnique({ where: key });

  if (existing) {
    await prisma.follow.delete({ where: key });
  } else {
    await prisma.follow.upsert({
      where: key,
      create: { followerId: auth.user.id, followingId: id },
      update: {},
    });

    await notifyNewFollower({
      followedId: id,
      followerName: auth.user.name ?? "Quelqu'un",
      followerId: auth.user.id,
    }).catch((error: Error) => {
      console.error("[follow] notification failed:", error.message);
    });
  }

  const [followerCount, followingCount] = await Promise.all([
    prisma.follow.count({ where: { followingId: id } }),
    prisma.follow.count({ where: { followerId: auth.user.id } }),
  ]);

  await publishRealtime(
    [userChannel(auth.user.id), userChannel(id)],
    "profile",
  );

  return NextResponse.json(
    {
      following: !existing,
      followerCount,
      followingCount,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
