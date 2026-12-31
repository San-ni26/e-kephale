/** Limites, types et détection des pièces jointes de la messagerie. */

import { detectProductImageMime } from "./product-images";

export const MAX_MESSAGE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 Mo
export const MAX_MESSAGE_VIDEO_BYTES = 30 * 1024 * 1024; // 30 Mo
export const MAX_MESSAGE_AUDIO_BYTES = 10 * 1024 * 1024; // 10 Mo

export type MessageMediaKind = "IMAGE" | "VIDEO" | "AUDIO";

export interface MessageMediaTypeInfo {
  extension: string;
  mimeType: string;
  kind: MessageMediaKind;
}

export const MESSAGE_MEDIA_TYPES: Record<string, MessageMediaTypeInfo> = {
  "image/jpeg": { extension: "jpg", mimeType: "image/jpeg", kind: "IMAGE" },
  "image/png": { extension: "png", mimeType: "image/png", kind: "IMAGE" },
  "image/webp": { extension: "webp", mimeType: "image/webp", kind: "IMAGE" },
  "video/mp4": { extension: "mp4", mimeType: "video/mp4", kind: "VIDEO" },
  "video/quicktime": {
    extension: "mov",
    mimeType: "video/quicktime",
    kind: "VIDEO",
  },
  "video/webm": { extension: "webm", mimeType: "video/webm", kind: "VIDEO" },
  "audio/webm": { extension: "webm", mimeType: "audio/webm", kind: "AUDIO" },
  "audio/ogg": { extension: "ogg", mimeType: "audio/ogg", kind: "AUDIO" },
  "audio/mp4": { extension: "m4a", mimeType: "audio/mp4", kind: "AUDIO" },
  "audio/mpeg": { extension: "mp3", mimeType: "audio/mpeg", kind: "AUDIO" },
  "audio/wav": { extension: "wav", mimeType: "audio/wav", kind: "AUDIO" },
};

/** Retire les paramètres de codec (`audio/webm;codecs=opus` → `audio/webm`). */
export function normalizeMediaMimeType(raw: string): string {
  return raw.split(";")[0]?.trim().toLowerCase() ?? "";
}

export function maxBytesForMediaKind(kind: MessageMediaKind): number {
  switch (kind) {
    case "IMAGE":
      return MAX_MESSAGE_IMAGE_BYTES;
    case "VIDEO":
      return MAX_MESSAGE_VIDEO_BYTES;
    case "AUDIO":
      return MAX_MESSAGE_AUDIO_BYTES;
  }
}

function hasFtypHeader(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString("ascii") === "ftyp"
  );
}

function hasEbmlHeader(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  );
}

function matchesSignature(buffer: Buffer, mimeType: string): boolean {
  switch (mimeType) {
    case "image/jpeg":
    case "image/png":
    case "image/webp":
      return detectProductImageMime(buffer) === mimeType;
    case "video/mp4":
    case "video/quicktime":
    case "audio/mp4":
      return hasFtypHeader(buffer);
    case "video/webm":
    case "audio/webm":
      return hasEbmlHeader(buffer);
    case "audio/ogg":
      return buffer.length >= 4 && buffer.subarray(0, 4).toString("ascii") === "OggS";
    case "audio/mpeg": {
      if (buffer.length >= 3 && buffer.subarray(0, 3).toString("ascii") === "ID3") {
        return true;
      }
      return (
        buffer.length >= 2 &&
        buffer[0] === 0xff &&
        (buffer[1]! & 0xe0) === 0xe0
      );
    }
    case "audio/wav":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WAVE"
      );
    default:
      return false;
  }
}

/**
 * Valide un fichier par son type déclaré et sa signature binaire réelle.
 * Renvoie les métadonnées canoniques ou `null` si le format n'est pas autorisé
 * ou si le contenu ne correspond pas au type déclaré.
 */
export function detectMessageMedia(
  buffer: Buffer,
  declaredMimeType: string,
): MessageMediaTypeInfo | null {
  if (buffer.length === 0) return null;
  const normalized = normalizeMediaMimeType(declaredMimeType);
  const info = MESSAGE_MEDIA_TYPES[normalized];
  if (!info) return null;
  if (!matchesSignature(buffer, normalized)) return null;
  return info;
}

/** Extension de fichier audio cohérente avec un type MIME de note vocale. */
export function audioExtensionForMimeType(rawMimeType: string): string {
  const mime = normalizeMediaMimeType(rawMimeType);
  return MESSAGE_MEDIA_TYPES[mime]?.extension ?? "webm";
}
