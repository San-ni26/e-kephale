import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

import { recordAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth";
import { IMAGE_TYPES, detectImageMime } from "@/lib/image-upload";
import {
  detectMessageMedia,
  maxBytesForMediaKind,
  MESSAGE_MEDIA_TYPES,
  normalizeMediaMimeType,
} from "@/lib/message-media";
import { toChatMessage } from "@/lib/message-view";
import { notifyNewMessage } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { publishRealtime, userChannel } from "@/lib/realtime";
import { deleteS3Object, getS3Bucket, getS3Client } from "@/lib/s3";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const KIND_LABELS = {
  IMAGE: "image (5 Mo max, JPEG/PNG/WebP)",
  VIDEO: "vidéo (30 Mo max, MP4/MOV/WebM)",
  AUDIO: "message vocal (10 Mo max)",
} as const;

const MAX_POSTER_BYTES = 3 * 1024 * 1024; // 3 Mo

/**
 * POST /api/conversations/[id]/media — envoie une pièce jointe dans une
 * discussion : photo, vidéo ou note vocale. Multipart form: `file`.
 * Le fichier est validé par magic bytes puis stocké dans le bucket S3 privé
 * sous `messages/<conversationId>/<userId>/<uuid>.<ext>` et lu via
 * `/api/messages/[messageId]/media` (authentifié, participant uniquement).
 */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const limit = await rateLimit({
    key: `message-media:${auth.user.id}`,
    limit: 60,
    windowSeconds: 600,
  });
  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Trop de fichiers envoyés. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const { id } = await params;
  const prisma = getPrisma();
  const conversation = await prisma.conversation.findFirst({
    where: { id, participants: { some: { userId: auth.user.id } } },
    select: {
      id: true,
      participants: { select: { userId: true } },
    },
  });
  if (!conversation) {
    return NextResponse.json(
      { error: "Discussion introuvable." },
      { status: 404 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Formulaire invalide." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Sélectionnez une photo, une vidéo ou un message vocal." },
      { status: 400 },
    );
  }

  const declaredMime = normalizeMediaMimeType(file.type);
  const typeInfo = MESSAGE_MEDIA_TYPES[declaredMime];
  if (!typeInfo) {
    return NextResponse.json(
      {
        error:
          "Format non autorisé. Formats acceptés : JPEG, PNG, WebP, MP4, MOV, WebM, OGG, MP3 ou WAV.",
      },
      { status: 415 },
    );
  }

  const maxBytes = maxBytesForMediaKind(typeInfo.kind);
  if (file.size > maxBytes) {
    return NextResponse.json(
      { error: `Fichier trop volumineux : ${KIND_LABELS[typeInfo.kind]}.` },
      { status: 413 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectMessageMedia(buffer, declaredMime);
  if (!detected) {
    return NextResponse.json(
      { error: "Le contenu du fichier ne correspond pas au format annoncé." },
      { status: 415 },
    );
  }

  const objectKey = `messages/${id}/${auth.user.id}/${crypto.randomUUID()}.${detected.extension}`;
  const fileName =
    file.name.trim().slice(0, 255) || `piece-jointe.${detected.extension}`;

  // Miniature (poster) optionnelle pour les vidéos, générée côté client.
  let posterBuffer: Buffer | null = null;
  let posterExtension: string | null = null;
  let posterMimeType: string | null = null;
  if (detected.kind === "VIDEO") {
    const posterField = form.get("poster");
    if (posterField instanceof File && posterField.size > 0) {
      if (posterField.size <= MAX_POSTER_BYTES) {
        const candidate = Buffer.from(await posterField.arrayBuffer());
        const detectedPoster = detectImageMime(candidate);
        if (detectedPoster && IMAGE_TYPES[detectedPoster]) {
          posterBuffer = candidate;
          posterExtension = IMAGE_TYPES[detectedPoster].extension;
          posterMimeType = detectedPoster;
        }
      }
    }
  }
  let posterKey: string | null = posterBuffer
    ? `messages/${id}/${auth.user.id}/${crypto.randomUUID()}-poster.${posterExtension}`
    : null;

  try {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: getS3Bucket(),
        Key: objectKey,
        Body: buffer,
        ContentType: detected.mimeType,
        ContentLength: buffer.length,
      }),
    );

    if (posterBuffer && posterKey && posterMimeType) {
      try {
        await getS3Client().send(
          new PutObjectCommand({
            Bucket: getS3Bucket(),
            Key: posterKey,
            Body: posterBuffer,
            ContentType: posterMimeType,
            ContentLength: posterBuffer.length,
          }),
        );
      } catch (posterError) {
        posterKey = null;
        console.warn(
          "[conversations/media] poster upload failed:",
          (posterError as Error).message,
        );
      }
    }

    const now = new Date();
    let message;
    try {
      const [created] = await prisma.$transaction([
        prisma.message.create({
          data: {
            conversationId: id,
            senderId: auth.user.id,
            kind: detected.kind,
            content: "",
            mediaKey: objectKey,
            posterKey,
            mimeType: detected.mimeType,
            mediaSize: buffer.length,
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
        prisma.upload.create({
          data: {
            userId: auth.user.id,
            bucket: getS3Bucket(),
            objectKey,
            fileName,
            mimeType: detected.mimeType,
            size: buffer.length,
          },
        }),
      ]);
      message = created;
    } catch (error) {
      await Promise.allSettled([
        deleteS3Object(objectKey),
        ...(posterKey ? [deleteS3Object(posterKey)] : []),
      ]);
      throw error;
    }

    await recordAudit({
      userId: auth.user.id,
      action: "message.media",
      entity: "message",
      entityId: message.id,
      ipAddress: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      metadata: {
        conversationId: id,
        kind: detected.kind,
        mimeType: detected.mimeType,
        size: buffer.length,
      },
    });

    // Notifier les autres participants même si l'application est fermée.
    const preview =
      detected.kind === "IMAGE"
        ? "Photo"
        : detected.kind === "VIDEO"
          ? "Vidéo"
          : "Message vocal";
    const senderName = auth.user.name ?? "Un utilisateur";
    await Promise.allSettled(
      conversation.participants
        .filter((participant) => participant.userId !== auth.user.id)
        .map((participant) =>
          notifyNewMessage({
            recipientId: participant.userId,
            senderName,
            conversationId: id,
            preview,
          }),
        ),
    );

    await publishRealtime(
      conversation.participants.map((participant) =>
        userChannel(participant.userId),
      ),
      "messages",
    );

    return NextResponse.json(
      { message: toChatMessage(message, auth.user.id) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[conversations/media] upload failed:", (error as Error).message);
    return NextResponse.json(
      { error: "Impossible d'envoyer le fichier pour le moment." },
      { status: 500 },
    );
  }
}
