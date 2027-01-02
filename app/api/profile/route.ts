import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext, toPublicUser } from "@/lib/auth";
import { businessImageUrls } from "@/lib/business-images";
import { getPrisma } from "@/lib/prisma";
import { reelPosterUrl } from "@/lib/reel-posters";
import type {
  FeedReel,
  ProfileBusinessSummary,
  ProfileData,
  ProfileSummaryUser,
} from "@/lib/types";
import { userProfileImageUrl } from "@/lib/user-images";

type ProfileReelRow = {
  id: string;
  userId: string;
  caption: string | null;
  location: string | null;
  videoUrl: string | null;
  posterKey: string | null;
  mimeType: string;
  createdAt: Date;
  user: { id: string; name: string | null; profileImageKey: string | null };
  product: {
    id: string;
    name: string;
    price: number;
    business: { id: string; name: string };
  } | null;
  _count: { likes: number; comments: number };
  likes: { userId: string }[];
};

function toFeedReel(reel: ProfileReelRow, viewerId: string): FeedReel {
  return {
    id: reel.id,
    caption: reel.caption,
    location: reel.location,
    videoUrl: reel.videoUrl ?? `/api/reels/${reel.id}/video`,
    posterUrl: reelPosterUrl(reel),
    mimeType: reel.mimeType,
    createdAt: reel.createdAt.toISOString(),
    author: {
      id: reel.user.id,
      name: reel.user.name ?? "Utilisateur",
      profileImageUrl: userProfileImageUrl(reel.user),
    },
    likeCount: reel._count.likes,
    commentCount: reel._count.comments,
    liked: reel.likes.length > 0,
    isOwner: reel.userId === viewerId,
    product: reel.product
      ? {
          id: reel.product.id,
          name: reel.product.name,
          price: reel.product.price,
          business: reel.product.business,
        }
      : null,
  };
}

const reelInclude = {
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
} as const;

/**
 * GET /api/profile — profil complet de l'utilisateur connecté : statistiques,
 * vidéos publiées, vidéos boutique (produit associé), vidéos aimées, boutiques,
 * abonnés et abonnements.
 */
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
  const userId = auth.user.id;

  const [
    reels,
    likedReels,
    businesses,
    followersCount,
    followingCount,
    followerRows,
    followingRows,
    followingIds,
  ] = await Promise.all([
    prisma.reel.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        ...reelInclude,
        likes: { where: { userId }, select: { userId: true } },
      },
    }),
    prisma.reel.findMany({
      where: { likes: { some: { userId } } },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        ...reelInclude,
        likes: { where: { userId }, select: { userId: true } },
      },
    }),
    prisma.business.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { products: true } } },
    }),
    prisma.follow.count({ where: { followingId: userId } }),
    prisma.follow.count({ where: { followerId: userId } }),
    prisma.follow.findMany({
      where: { followingId: userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        follower: { select: { id: true, name: true, profileImageKey: true } },
      },
    }),
    prisma.follow.findMany({
      where: { followerId: userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        following: { select: { id: true, name: true, profileImageKey: true } },
      },
    }),
    prisma.follow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    }),
  ]);

  const followedIds = new Set(followingIds.map((row) => row.followingId));

  const mappedReels = reels.map((reel) => toFeedReel(reel, userId));
  const shopReels = mappedReels.filter((reel) => reel.product !== null);
  const totalLikes = reels.reduce((sum, reel) => sum + reel._count.likes, 0);

  const profileBusinesses: ProfileBusinessSummary[] = businesses.map(
    (business) => ({
      id: business.id,
      name: business.name,
      category: business.category,
      profileImageUrl: businessImageUrls(business).profileImageUrl,
      productCount: business._count.products,
    }),
  );

  const followers: ProfileSummaryUser[] = followerRows.map((row) => ({
    id: row.follower.id,
    name: row.follower.name ?? "Utilisateur",
    profileImageUrl: userProfileImageUrl(row.follower),
    isFollowing: followedIds.has(row.follower.id),
  }));

  const following: ProfileSummaryUser[] = followingRows.map((row) => ({
    id: row.following.id,
    name: row.following.name ?? "Utilisateur",
    profileImageUrl: userProfileImageUrl(row.following),
    isFollowing: true,
  }));

  const data: ProfileData = {
    user: {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      phone: auth.user.phone,
      bio: auth.user.bio ?? null,
      createdAt: auth.user.createdAt.toISOString(),
      profileImageUrl: toPublicUser(auth.user).profileImageUrl,
    },
    stats: {
      followers: followersCount,
      following: followingCount,
      likes: totalLikes,
      reels: mappedReels.length,
      shopReels: shopReels.length,
    },
    reels: mappedReels,
    shopReels,
    likedReels: likedReels.map((reel) => toFeedReel(reel, userId)),
    businesses: profileBusinesses,
    followers,
    following,
  };

  return jsonWithEtag(request, data);
}
