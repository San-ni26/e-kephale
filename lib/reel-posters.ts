/**
 * URL de miniature (poster) d'un reel vidéo.
 *
 * - Reels importés : poster privé stocké dans S3, servi par l'API authentifiée.
 * - Reels d'exemple statiques (`/reels/sample-1.mp4`) : poster JPG statique
 *   généré à côté de la vidéo (`/reels/sample-1.jpg`).
 */
export function reelPosterUrl(reel: {
  id: string;
  posterKey?: string | null;
  videoUrl?: string | null;
}): string | null {
  if (reel.posterKey) {
    return `/api/reels/${reel.id}/poster`;
  }
  if (reel.videoUrl?.startsWith("/reels/")) {
    const [path, query] = reel.videoUrl.split("?");
    const jpg = path.replace(/\.[^./]+$/, ".jpg");
    return query ? `${jpg}?${query}` : jpg;
  }
  return null;
}
