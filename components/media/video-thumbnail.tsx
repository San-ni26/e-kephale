"use client";

import { useEffect, useRef, useState } from "react";
import { Film } from "lucide-react";

import { thumbnailUrl } from "@/lib/thumbnails";
import { captureVideoPosterFromUrl } from "@/lib/video-poster";
import { cn } from "@/lib/utils";

interface VideoThumbnailProps {
  src: string;
  posterUrl?: string | null;
  alt?: string;
  className?: string;
}

interface CapturedPoster {
  src: string;
  url: string | null;
  failed: boolean;
}

/**
 * Miniature de vidéo affichée sans lecture automatique :
 * 1. utilise le poster fourni par l'API/statique ;
 * 2. sinon capture paresseusement une frame quand la tuile approche du
 *    viewport (métadonnées uniquement) ;
 * 3. en attendant, affiche un visuel de remplacement neutre.
 */
export function VideoThumbnail({
  src,
  posterUrl,
  alt = "",
  className,
}: VideoThumbnailProps) {
  const holderRef = useRef<HTMLSpanElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [failedPosterUrl, setFailedPosterUrl] = useState<string | null>(null);
  const [captured, setCaptured] = useState<CapturedPoster | null>(null);

  useEffect(() => {
    if (posterUrl || nearViewport) return;
    const node = holderRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setNearViewport(true), 0);
      return () => window.clearTimeout(timer);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [posterUrl, nearViewport]);

  const directPoster =
    posterUrl && failedPosterUrl !== posterUrl
      ? thumbnailUrl(posterUrl, 640) ?? posterUrl
      : null;
  const fallbackPoster = captured?.src === src ? captured.url : null;
  const captureFailed = captured?.src === src && captured.failed;
  const resolvedPoster = directPoster ?? fallbackPoster;

  useEffect(() => {
    if (resolvedPoster || !nearViewport || !src || captureFailed) return;
    let cancelled = false;
    void captureVideoPosterFromUrl(src).then((capturedUrl) => {
      if (cancelled) return;
      setCaptured({ src, url: capturedUrl, failed: !capturedUrl });
    });
    return () => {
      cancelled = true;
    };
  }, [captureFailed, nearViewport, resolvedPoster, src]);

  return (
    <span
      ref={holderRef}
      className={cn(
        "relative flex h-full w-full items-center justify-center overflow-hidden bg-neutral-900",
        className,
      )}
    >
      {resolvedPoster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedPoster}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => {
            if (directPoster && posterUrl) {
              setFailedPosterUrl(posterUrl);
            } else {
              setCaptured({ src, url: null, failed: true });
            }
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black text-white/30">
          <Film className="size-6" />
        </span>
      )}
    </span>
  );
}
