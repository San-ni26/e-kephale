import { NextResponse, type NextRequest } from "next/server";

/**
 * Paths commonly probed by automated scanners. Returning early with a plain
 * 404 keeps the app logs clean and reduces the exposed surface.
 */
const BLOCKED_PATH_PATTERNS: RegExp[] = [
  /^\/\.env/i,
  /^\/\.git/i,
  /^\/\.svn/i,
  /^\/\.aws/i,
  /^\/\.DS_Store$/i,
  /^\/wp-(admin|login|content|includes)/i,
  /^\/xmlrpc\.php$/i,
  /^\/phpmyadmin/i,
  /^\/vendor\/phpunit/i,
  /^\/actuator/i,
  /^\/server-status$/i,
];

/** Routes of the authenticated app shell (bottom navigation). */
const APP_ROUTE_PREFIXES = [
  "/carte",
  "/panier",
  "/commandes",
  "/commerce",
  "/livraison",
  "/boutiques",
  "/produits",
  "/messages",
  "/profil",
  "/parametres",
];
const SESSION_COOKIE = "ekephale_session";

function isAppRoute(pathname: string): boolean {
  if (pathname === "/") return true;
  return APP_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestId = crypto.randomUUID();

  if (BLOCKED_PATH_PATTERNS.some((pattern) => pattern.test(pathname))) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "x-robots-tag": "noindex",
      },
    });
  }

  // Gate the app shell on the presence of a session cookie.
  // The session itself is validated server-side on every API route.
  if (isAppRoute(pathname) && !request.cookies.get(SESSION_COOKIE)?.value) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/connexion";
    loginUrl.search = "";
    const redirect = NextResponse.redirect(loginUrl);
    redirect.headers.set("x-request-id", requestId);
    redirect.headers.set("Cache-Control", "no-store");
    return redirect;
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("x-request-id", requestId);

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|sw.js|offline.html|icons/|reels/|api/reels/upload|api/conversations/[^/]+/media).*)",
  ],
};
