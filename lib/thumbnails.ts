/**
 * Miniatures d'images : largeurs canoniques et construction d'URL.
 *
 * Les visuels privés sont servis par des routes `/api/...` qui acceptent
 * `?w=<largeur>` pour renvoyer une version WebP redimensionnée côté serveur.
 * Les URLs versionnées (`?v=...`) peuvent être mises en cache longtemps par
 * le navigateur et le service worker.
 */

export const THUMBNAIL_WIDTHS = [160, 320, 480, 640, 960, 1280] as const;

export type ThumbnailWidth = (typeof THUMBNAIL_WIDTHS)[number];

/** Routes d'images privées compatibles avec le redimensionnement serveur. */
const THUMBNAIL_ROUTE_PATTERN =
  /^\/api\/(?:products\/[^/]+\/images\/\d+|businesses\/[^/]+\/images\/[^/]+|users\/[^/]+\/avatar|messages\/[^/]+\/media|reels\/[^/]+\/poster)(?:[?#]|$)/;

/** Valide la largeur demandée (`?w=`) contre la liste canonique. */
export function parseThumbnailWidth(
  value: string | null | undefined,
): ThumbnailWidth | null {
  if (!value) return null;
  const parsed = Number(value);
  return (THUMBNAIL_WIDTHS as readonly number[]).includes(parsed)
    ? (parsed as ThumbnailWidth)
    : null;
}

/** Choisit la plus petite largeur canonique supérieure ou égale au besoin. */
export function normalizeThumbnailWidth(width: number): ThumbnailWidth {
  return (
    THUMBNAIL_WIDTHS.find((candidate) => candidate >= width) ??
    THUMBNAIL_WIDTHS[THUMBNAIL_WIDTHS.length - 1]
  );
}

export function isThumbnailRouteUrl(url: string): boolean {
  return THUMBNAIL_ROUTE_PATTERN.test(url);
}

/**
 * Ajoute `w=<largeur>` aux URLs d'images privées. Les URLs locales (blob:,
 * data:) et les fichiers statiques (déjà optimisés) sont renvoyés tels quels.
 */
export function thumbnailUrl(
  url: string | null | undefined,
  width: number,
): string | null {
  if (!url) return null;
  if (!isThumbnailRouteUrl(url)) return url;
  if (/([?&])w=\d+/.test(url)) return url;
  const canonical = normalizeThumbnailWidth(width);
  return `${url}${url.includes("?") ? "&" : "?"}w=${canonical}`;
}
