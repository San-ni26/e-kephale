/** Sérialisation des messages de discussion pour l'API et l'interface. */

import type { MessageKind } from "@/lib/generated/prisma/client";

export interface MessageWithSender {
  id: string;
  content: string;
  kind: MessageKind;
  mediaKey: string | null;
  posterKey: string | null;
  mimeType: string | null;
  mediaSize: number | null;
  createdAt: Date;
  sender: { id: string; name: string | null };
}

export function toChatMessage(message: MessageWithSender, viewerId: string) {
  return {
    id: message.id,
    content: message.content,
    kind: message.kind,
    mediaUrl: message.mediaKey ? `/api/messages/${message.id}/media` : null,
    posterUrl: message.posterKey
      ? `/api/messages/${message.id}/media?poster=1`
      : null,
    mimeType: message.mimeType,
    mediaSize: message.mediaSize,
    createdAt: message.createdAt.toISOString(),
    sender: {
      id: message.sender.id,
      name: message.sender.name ?? "Utilisateur",
    },
    isMine: message.sender.id === viewerId,
  };
}
