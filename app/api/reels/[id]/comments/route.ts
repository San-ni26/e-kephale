import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { notifyReelComment } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { CATALOG_CHANNEL, publishRealtime } from "@/lib/realtime";
import {
  firstIssueMessage,
  reelCommentSchema,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/reels/[id]/comments — latest comments for a reel. */
export async function GET(request: Request, { params }: RouteParams) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await params;
  const prisma = getPrisma();

  const reel = await prisma.reel.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!reel) {
    return NextResponse.json({ error: "Reel introuvable." }, { status: 404 });
  }

  const comments = await prisma.reelComment.findMany({
    where: { reelId: id },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { user: { select: { id: true, name: true } } },
  });

  return jsonWithEtag(request, {
    comments: comments.reverse().map((comment) => ({
      id: comment.id,
      content: comment.content,
      createdAt: comment.createdAt,
      author: {
        id: comment.user.id,
        name: comment.user.name ?? "Utilisateur",
      },
      isOwner: comment.userId === auth.user.id,
    })),
  });
}

/** POST /api/reels/[id]/comments — adds a comment. */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `reel-comment:${auth.user.id}`,
    limit: 20,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de commentaires. Réessayez dans un instant." },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = reelCommentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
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

  const comment = await prisma.reelComment.create({
    data: {
      reelId: id,
      userId: auth.user.id,
      content: parsed.data.content,
    },
    include: { user: { select: { id: true, name: true } } },
  });

  if (reel.userId !== auth.user.id) {
    await notifyReelComment({
      reelOwnerId: reel.userId,
      commenterName: auth.user.name ?? "Quelqu'un",
      commenterId: auth.user.id,
      reelId: id,
      commentPreview: parsed.data.content.slice(0, 140),
    }).catch((error: Error) => {
      console.error("[reels] notification commentaire failed:", error.message);
    });
  }

  await publishRealtime(CATALOG_CHANNEL, "reels");

  return NextResponse.json(
    {
      comment: {
        id: comment.id,
        content: comment.content,
        createdAt: comment.createdAt,
        author: {
          id: comment.user.id,
          name: comment.user.name ?? "Utilisateur",
        },
        isOwner: true,
      },
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
