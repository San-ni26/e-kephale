import { connection, NextResponse } from "next/server";

import { jsonWithEtag } from "@/lib/api-cache";
import { getAuthContext } from "@/lib/auth";
import { toChatMessage } from "@/lib/message-view";
import { notifyNewMessage } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { publishRealtime, userChannel } from "@/lib/realtime";
import {
  firstIssueMessage,
  messageSchema,
  toApiIssues,
} from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET /api/conversations/[id]/messages — thread for a participant only. */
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

  const conversation = await prisma.conversation.findFirst({
    where: {
      id,
      participants: { some: { userId: auth.user.id } },
    },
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
        include: { user: { select: { id: true, name: true, phone: true } } },
      },
    },
  });

  if (!conversation) {
    return NextResponse.json(
      { error: "Discussion introuvable." },
      { status: 404 },
    );
  }

  const messages = await prisma.message.findMany({
    where: { conversationId: id },
    orderBy: { createdAt: "asc" },
    take: 200,
    include: { sender: { select: { id: true, name: true } } },
  });

  const other = conversation.participants.find(
    (participant) => participant.userId !== auth.user.id,
  );

  return jsonWithEtag(request, {
    conversation: {
      id: conversation.id,
      business: conversation.business
        ? {
            id: conversation.business.id,
            name: conversation.business.name,
            category: conversation.business.category,
            phone: conversation.business.phone,
          }
        : null,
      isBusinessOwner: conversation.business?.ownerId === auth.user.id,
      other: other
        ? {
            id: other.user.id,
            name: other.user.name ?? "Utilisateur",
            phone: other.user.phone ?? null,
          }
        : null,
    },
    messages: messages.map((message) => toChatMessage(message, auth.user.id)),
  });
}

/** POST /api/conversations/[id]/messages — sends a message. */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `message-send:${auth.user.id}`,
    limit: 60,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Trop de messages. Patientez un instant." },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const parsed = messageSchema.safeParse(json);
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

  const participants = await prisma.conversationParticipant.findMany({
    where: { conversationId: id },
    select: { userId: true },
  });
  if (!participants.some((participant) => participant.userId === auth.user.id)) {
    return NextResponse.json(
      { error: "Discussion introuvable." },
      { status: 404 },
    );
  }

  const now = new Date();
  const [message] = await prisma.$transaction([
    prisma.message.create({
      data: {
        conversationId: id,
        senderId: auth.user.id,
        content: parsed.data.content,
      },
      include: { sender: { select: { id: true, name: true } } },
    }),
    prisma.conversation.update({
      where: { id },
      data: { updatedAt: now },
    }),
    prisma.conversationParticipant.update({
      where: {
        conversationId_userId: { conversationId: id, userId: auth.user.id },
      },
      data: { lastReadAt: now },
    }),
  ]);

  // Envoi des notifications aux autres participants.
  const otherParticipants = participants.filter(
    (participant) => participant.userId !== auth.user.id,
  );
  const senderName = auth.user.name ?? "Un utilisateur";
  const preview = parsed.data.content.substring(0, 100);

  await Promise.allSettled(
    otherParticipants.map((participant) =>
      notifyNewMessage({
        recipientId: participant.userId,
        senderName,
        conversationId: id,
        preview,
      }),
    ),
  );

  await publishRealtime(
    participants.map((participant) => userChannel(participant.userId)),
    "messages",
  );

  return NextResponse.json(
    { message: toChatMessage(message, auth.user.id) },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
