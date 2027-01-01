import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { publishRealtime, userChannel } from "@/lib/realtime";
import {
  conversationCreateSchema,
  firstIssueMessage,
  toApiIssues,
} from "@/lib/validation";

interface ParticipantWithUser {
  userId: string;
  lastReadAt: Date | null;
  user: { id: string; name: string | null };
}

function pickOtherParticipant(
  participants: ParticipantWithUser[],
  userId: string,
) {
  const other = participants.find((participant) => participant.userId !== userId);
  if (!other) return null;
  return { id: other.user.id, name: other.user.name ?? "Utilisateur" };
}

function publicBusiness(
  business: {
    id: string;
    name: string;
    category: string;
    phone: string | null;
  } | null,
) {
  if (!business) return null;
  return {
    id: business.id,
    name: business.name,
    category: business.category,
    phone: business.phone,
  };
}

/** GET /api/conversations — inbox for the signed-in user. */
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
  const [rows, ownedBusiness] = await Promise.all([
    prisma.conversation.findMany({
      where: { participants: { some: { userId: auth.user.id } } },
      orderBy: { updatedAt: "desc" },
      include: {
        business: {
          select: {
            id: true,
            name: true,
            category: true,
            phone: true,
            ownerId: true,
          },
        },
        participants: {
          include: { user: { select: { id: true, name: true } } },
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            content: true,
            kind: true,
            senderId: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.business.findFirst({
      where: { ownerId: auth.user.id },
      select: { id: true },
    }),
  ]);

  const conversations = await Promise.all(
    rows.map(async (conversation) => {
      const me = conversation.participants.find(
        (participant) => participant.userId === auth.user.id,
      );
      const lastReadAt = me?.lastReadAt ?? null;

      const unreadCount = await prisma.message.count({
        where: {
          conversationId: conversation.id,
          senderId: { not: auth.user.id },
          ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {}),
        },
      });

      return {
        id: conversation.id,
        business: publicBusiness(conversation.business),
        isBusinessOwner: conversation.business?.ownerId === auth.user.id,
        other: pickOtherParticipant(conversation.participants, auth.user.id),
        lastMessage: conversation.messages[0] ?? null,
        unreadCount,
        updatedAt: conversation.updatedAt,
      };
    }),
  );

  return jsonWithEtag(request, {
    conversations,
    hasBusiness: Boolean(ownedBusiness),
  });
}

/**
 * POST /api/conversations — starts (or reopens) a discussion with a shop.
 * Reuses the existing conversation between the user and the shop owner.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `conversation-create:${auth.user.id}`,
    limit: 30,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json({ error: "Trop de requêtes." }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = conversationCreateSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: firstIssueMessage(parsed.error),
        issues: toApiIssues(parsed.error),
      },
      { status: 400 },
    );
  }

  const prisma = getPrisma();
  const business = await prisma.business.findUnique({
    where: { id: parsed.data.businessId },
    select: { id: true, name: true, category: true, ownerId: true, isActive: true },
  });

  if (!business || !business.isActive) {
    return NextResponse.json(
      { error: "Commerce introuvable." },
      { status: 404 },
    );
  }
  if (!business.ownerId) {
    return NextResponse.json(
      { error: "Ce commerce n'a pas de contact disponible pour le moment." },
      { status: 400 },
    );
  }
  if (business.ownerId === auth.user.id) {
    return NextResponse.json(
      { error: "Vous ne pouvez pas discuter avec votre propre commerce." },
      { status: 400 },
    );
  }

  const include = {
    business: {
      select: {
        id: true,
        name: true,
        category: true,
        phone: true,
        ownerId: true,
      },
    },
    participants: {
      include: { user: { select: { id: true, name: true } } },
    },
  } as const;

  const existing = await prisma.conversation.findFirst({
    where: {
      businessId: business.id,
      AND: [
        { participants: { some: { userId: auth.user.id } } },
        { participants: { some: { userId: business.ownerId } } },
      ],
    },
    include,
  });

  if (existing) {
    return NextResponse.json(
      {
        conversation: {
          id: existing.id,
          business: publicBusiness(existing.business),
          isBusinessOwner: existing.business?.ownerId === auth.user.id,
          other: pickOtherParticipant(existing.participants, auth.user.id),
          lastMessage: null,
          unreadCount: 0,
          updatedAt: existing.updatedAt,
        },
        created: false,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const created = await prisma.conversation.create({
    data: {
      businessId: business.id,
      participants: {
        create: [{ userId: auth.user.id }, { userId: business.ownerId }],
      },
    },
    include,
  });

  await publishRealtime(
    [userChannel(auth.user.id), userChannel(business.ownerId)],
    "messages",
  );

  return NextResponse.json(
    {
      conversation: {
        id: created.id,
        business: publicBusiness(created.business),
        isBusinessOwner: created.business?.ownerId === auth.user.id,
        other: pickOtherParticipant(created.participants, auth.user.id),
        lastMessage: null,
        unreadCount: 0,
        updatedAt: created.updatedAt,
      },
      created: true,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
