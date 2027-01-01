import "server-only";

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Sérialise une réponse JSON avec un ETag fort.
 *
 * Le client renvoie `If-None-Match` lors des revalidations : si la ressource
 * n'a pas changé, le serveur répond `304 Not Modified` sans corps, ce qui
 * évite de retélécharger le fil ou le profil à chaque retour dans la page.
 */
export function jsonWithEtag(
  request: Request,
  data: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): NextResponse {
  const body = JSON.stringify(data);
  const etag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  const headers = new Headers(init.headers);
  headers.set("ETag", etag);
  headers.set("Cache-Control", "private, no-cache");
  headers.set("Vary", "Cookie");

  const ifNoneMatch = request.headers.get("if-none-match");
  if (
    ifNoneMatch &&
    ifNoneMatch
      .split(",")
      .map((value) => value.trim())
      .includes(etag)
  ) {
    return new NextResponse(null, { status: 304, headers });
  }

  headers.set("Content-Type", "application/json; charset=utf-8");
  return new NextResponse(body, { status: init.status ?? 200, headers });
}

/**
 * Cache navigateur des images privées.
 * Les URLs versionnées (`?v=<jeton>`) sont immuables ; la clé S3 change à
 * chaque nouvel upload, le navigateur n'a donc jamais besoin de revalider.
 */
export function imageCacheControl(request: Request, fallbackSeconds = 300): string {
  const versioned = new URL(request.url).searchParams.has("v");
  return versioned
    ? "private, max-age=31536000, immutable"
    : `private, max-age=${fallbackSeconds}`;
}
