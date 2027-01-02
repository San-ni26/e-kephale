import "server-only";

import { createHash } from "node:crypto";
import sharp from "sharp";

import { imageCacheControl } from "@/lib/api-cache";

const MEMORY_CACHE_LIMIT = 160;
const thumbnailCache = new Map<string, Buffer>();

async function renderThumbnail(
  bytes: Uint8Array,
  width: number,
  cacheKey: string,
): Promise<Buffer> {
  const key = `${cacheKey}:${width}`;
  const cached = thumbnailCache.get(key);
  if (cached) {
    // Remet en fin de Map pour conserver un comportement LRU simple.
    thumbnailCache.delete(key);
    thumbnailCache.set(key, cached);
    return cached;
  }

  const output = await sharp(Buffer.from(bytes), { failOn: "none" })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 74, effort: 4 })
    .toBuffer();

  thumbnailCache.set(key, output);
  while (thumbnailCache.size > MEMORY_CACHE_LIMIT) {
    const oldest = thumbnailCache.keys().next().value;
    if (oldest === undefined) break;
    thumbnailCache.delete(oldest);
  }
  return output;
}

export interface ThumbnailResponseInput {
  bytes: Uint8Array;
  /** Identifiant stable de l'objet source (clé S3) pour le cache mémoire. */
  cacheKey: string;
  width: number;
  /** Force un cache navigateur immuable (médias d'un message, poster de reel). */
  immutable?: boolean;
}

/** Renvoie une miniature WebP avec cache mémoire et ETag. */
export async function thumbnailResponse(
  request: Request,
  { bytes, cacheKey, width, immutable = false }: ThumbnailResponseInput,
): Promise<Response> {
  let output: Buffer;
  try {
    output = await renderThumbnail(bytes, width, cacheKey);
  } catch (error) {
    console.error(
      "[thumbnails] generation failed:",
      (error as Error).message,
    );
    return new Response(
      JSON.stringify({ error: "Impossible de générer la miniature." }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const etag = `"thumb-${createHash("sha1").update(output).digest("base64url")}"`;
  const cacheControl = immutable
    ? "private, max-age=31536000, immutable"
    : imageCacheControl(request);
  const headers = new Headers({
    "Content-Type": "image/webp",
    "Cache-Control": cacheControl,
    ETag: etag,
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  });

  const ifNoneMatch = request.headers.get("if-none-match");
  if (
    ifNoneMatch &&
    ifNoneMatch
      .split(",")
      .map((value) => value.trim())
      .includes(etag)
  ) {
    return new Response(null, { status: 304, headers });
  }

  headers.set("Content-Length", String(output.length));
  return new Response(new Uint8Array(output), { status: 200, headers });
}
