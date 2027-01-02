import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { reelPosterUrl } from "@/lib/reel-posters";
import { userProfileImageUrl } from "@/lib/user-images";

export interface FeedReel {
  id: string;
  caption: string | null;
  location: string | null;
  videoUrl: string;
  posterUrl: string | null;
  mimeType: string;
  createdAt: Date;
  author: { id: string; name: string; profileImageUrl: string | null };
  likeCount: number;
  commentCount: number;
  liked: boolean;
  isOwner: boolean;
  product: {
    id: string;
    name: string;
    price: number;
    business: { id: string; name: string };
  } | null;
}

/** GET /api/reels — vertical feed with like state for the current user. */
export async function GET(request: Request) {
  await connection();
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const prisma = getPrisma();
  const reels = await prisma.reel.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      user: { select: { id: true, name: true, profileImageKey: true } },
      product: {
        select: {
          id: true,
          name: true,
          price: true,
          business: { select: { id: true, name: true } },
        },
      },
      _count: { select: { likes: true, comments: true } },
      likes: {
        where: { userId: auth.user.id },
        select: { userId: true },
      },
    },
  });

  const feed: FeedReel[] = reels.map((reel) => ({
    id: reel.id,
    caption: reel.caption,
    location: reel.location,
    videoUrl: reel.videoUrl ?? `/api/reels/${reel.id}/video`,
    posterUrl: reelPosterUrl(reel),
    mimeType: reel.mimeType,
    createdAt: reel.createdAt,
    author: {
      id: reel.user.id,
      name: reel.user.name ?? "Utilisateur",
      profileImageUrl: userProfileImageUrl(reel.user),
    },
    likeCount: reel._count.likes,
    commentCount: reel._count.comments,
    liked: reel.likes.length > 0,
    isOwner: reel.userId === auth.user.id,
    product: reel.product
      ? {
          id: reel.product.id,
          name: reel.product.name,
          price: reel.product.price,
          business: reel.product.business,
        }
      : null,
  }));

  return jsonWithEtag(request, { reels: feed });
}
