"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Heart,
  MapPin,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Share2,
  ShoppingBag,
  Volume2,
  VolumeX,
} from "lucide-react";

import { UserAvatar } from "@/components/user-avatar";
import { formatFcfa } from "@/lib/geo";
import { formatCount, timeAgo } from "@/lib/format";
import type { FeedReel } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ReelSlideProps {
  reel: FeedReel;
  index: number;
  active: boolean;
  /** Vrai pour le reel actif et ses voisins immédiats : limite les téléchargements. */
  shouldLoad: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onAutoplayBlocked: () => void;
  onLike: (reelId: string) => void;
  onOpenComments: (reel: FeedReel) => void;
  onShare: (reel: FeedReel) => void;
  onPublish: () => void;
}

export function ReelSlide({
  reel,
  index,
  active,
  shouldLoad,
  muted,
  onToggleMute,
  onAutoplayBlocked,
  onLike,
  onOpenComments,
  onShare,
  onPublish,
}: ReelSlideProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const burstTimer = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  const autoplayBlockedRef = useRef(onAutoplayBlocked);
  const [paused, setPaused] = useState(true);
  const [burst, setBurst] = useState(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    autoplayBlockedRef.current = onAutoplayBlocked;
  }, [onAutoplayBlocked]);

  // Lecture automatique du reel actif avec tentative de son.
  // Si le navigateur bloque l'autoplay sonore, on bascule en muet et on
  // signale le blocage au fil pour proposer « Activer le son ».
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!shouldLoad) {
      video.pause();
      if (video.hasAttribute("src")) {
        video.removeAttribute("src");
        video.load();
      }
      return;
    }

    if (!active) {
      video.pause();
      return;
    }

    let cancelled = false;

    const start = async () => {
      try {
        video.currentTime = 0;
      } catch {
        // Seeking may throw before metadata is loaded; playback still starts.
      }
      video.muted = mutedRef.current;

      try {
        await video.play();
        if (!cancelled) setPaused(false);
      } catch (error) {
        if (cancelled) return;
        const name =
          typeof error === "object" && error && "name" in error
            ? (error as { name?: string }).name
            : "";
        if (!mutedRef.current && name === "NotAllowedError") {
          autoplayBlockedRef.current();
          video.muted = true;
          try {
            await video.play();
            if (!cancelled) setPaused(false);
            return;
          } catch {
            // Même le muet a été refusé : l'utilisateur relancera manuellement.
          }
        }
        if (!cancelled) setPaused(true);
      }
    };

    void start();
    return () => {
      cancelled = true;
      // Quitter l'accueil (ou masquer la vue via React Activity) démonte les
      // effets : la vidéo doit s'arrêter immédiatement, pas continuer en fond.
      video.pause();
    };
  }, [active, shouldLoad]);

  // Applique le son demandé sans redémarrer la vidéo en cours.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    if (active && shouldLoad && !muted && video.paused && video.getAttribute("src")) {
      void video
        .play()
        .then(() => setPaused(false))
        .catch(() => setPaused(true));
    }
  }, [muted, active, shouldLoad]);

  // Met la vidéo en pause quand l'application passe en arrière-plan.
  useEffect(() => {
    if (!active || !shouldLoad) return;
    const video = videoRef.current;
    if (!video) return;

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        video.pause();
      } else {
        void video
          .play()
          .then(() => setPaused(false))
          .catch(() => setPaused(true));
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      video.pause();
    };
  }, [active, shouldLoad]);

  useEffect(() => {
    return () => {
      if (burstTimer.current) window.clearTimeout(burstTimer.current);
    };
  }, []);

  const togglePlay = useCallback(() => {
    if (!active) return;
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video
        .play()
        .then(() => setPaused(false))
        .catch(() => setPaused(true));
    } else {
      video.pause();
      setPaused(true);
    }
  }, [active]);

  function handleDoubleClick() {
    if (!reel.liked) onLike(reel.id);
    setBurst(true);
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
    burstTimer.current = window.setTimeout(() => setBurst(false), 750);
  }

  return (
    <article
      data-reel-index={index}
      className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black"
      aria-label={`Reel de ${reel.author.name}`}
    >
      <video
        ref={videoRef}
        src={shouldLoad ? reel.videoUrl : undefined}
        poster={reel.posterUrl ?? undefined}
        className="absolute inset-0 h-full w-full object-cover"
        loop
        playsInline
        muted={muted}
        preload={active ? "auto" : shouldLoad ? "metadata" : "none"}
        disablePictureInPicture
        onClick={togglePlay}
        onDoubleClick={handleDoubleClick}
        onPlaying={() => setPaused(false)}
        onPause={() => setPaused(true)}
        aria-label={reel.caption ?? `Reel de ${reel.author.name}`}
      />

      {/* Scrims for legibility */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/95 via-black/55 to-transparent" />

      {/* Segmented progress
      <div className="absolute inset-x-0 top-0 z-20 flex gap-1 px-3 pt-3">
        {Array.from({ length: total }).map((_, segment) => (
          <span
            key={segment}
            className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25"
          >
            <span
              className="block h-full rounded-full bg-white transition-[width] duration-200 ease-linear"
              style={{
                width:
                  segment < index
                    ? "100%"
                    : segment === index
                      ? `${Math.round(progress * 100)}%`
                      : "0%",
              }}
            />
          </span>
        ))}
      </div> */}

      {/* Top bar — la vidéo reste collée au bord supérieur, les contrôles
          restent sous la barre d'état du téléphone. */}
      <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-3 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur-md">
          <span className="size-1.5 rounded-full bg-white" />
          Pour vous
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPublish}
            aria-label="Publier un reel"
            className="flex size-10 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-md transition hover:bg-black/55 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <Plus className="size-[18px]" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? "Activer le son" : "Couper le son"}
            aria-pressed={!muted}
            className="flex size-10 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-md transition hover:bg-black/55 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            {muted ? (
              <VolumeX className="size-[18px]" />
            ) : (
              <Volume2 className="size-[18px]" />
            )}
          </button>
        </div>
      </div>

      {/* Paused indicator */}
      {active && paused && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span className="flex size-16 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md">
            <Play className="ml-0.5 size-7 fill-white" />
          </span>
        </div>
      )}

      {/* Hidden play/pause affordance for screen readers */}
      {active && (
        <button
          type="button"
          onClick={togglePlay}
          className="sr-only"
          aria-label={paused ? "Lire la vidéo" : "Mettre la vidéo en pause"}
        >
          {paused ? <Play /> : <Pause />}
        </button>
      )}

      {/* Double-tap heart */}
      {burst && (
        <Heart className="animate-heart-burst pointer-events-none absolute left-1/2 top-1/2 z-30 size-28 -translate-x-1/2 -translate-y-1/2 fill-white text-white drop-shadow-2xl" />
      )}

      {/* Bottom overlay — laisse passer la barre flottante en bas. */}
      <div className="absolute inset-x-0 bottom-0 z-20 space-y-3 p-4 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] text-white lg:pb-5">
        <div className="flex items-center gap-2.5">
          <UserAvatar
            name={reel.author.name}
            src={reel.author.profileImageUrl}
            className="size-9 bg-white text-[11px] text-black"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">
              {reel.author.name}
            </p>
            <p className="text-[11px] text-white/70">
              {timeAgo(reel.createdAt)}
              {reel.isOwner ? " · Votre reel" : ""}
            </p>
          </div>
        </div>

        {reel.caption && (
          <p className="line-clamp-2 text-sm leading-5 text-white/95">
            {reel.caption}
          </p>
        )}

        {reel.location && (
          <p className="flex items-center gap-1 text-[11px] text-white/75">
            <MapPin className="size-3.5" />
            {reel.location}
          </p>
        )}

        {reel.product && (
          <Link
            href={`/produits/${reel.product.id}`}
            className="flex items-center justify-between gap-3 rounded-xl border border-white/20 bg-black/45 p-2.5 backdrop-blur-md transition-colors hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            aria-label={`Passer la commande : ${reel.product.name}`}
          >
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-white">
                {reel.product.name}
              </span>
              <span className="block truncate text-[11px] text-white/70">
                {reel.product.business.name} · {formatFcfa(reel.product.price)}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-black">
              <ShoppingBag className="size-3.5" />
              Passer la commande
            </span>
          </Link>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onLike(reel.id)}
            aria-label={reel.liked ? "Retirer le like" : "Aimer ce reel"}
            aria-pressed={reel.liked}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold backdrop-blur-md transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
              reel.liked
                ? "border-white/60 bg-white text-black"
                : "border-white/20 bg-white/10 text-white hover:bg-white/20",
            )}
          >
            <Heart
              className={cn(
                "size-[18px] transition-transform",
                reel.liked && "scale-110 fill-current",
              )}
            />
            {formatCount(reel.likeCount)}
          </button>

          <button
            type="button"
            onClick={() => onOpenComments(reel)}
            aria-label="Ouvrir les commentaires"
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <MessageCircle className="size-[18px]" />
            {formatCount(reel.commentCount)}
          </button>

          <button
            type="button"
            onClick={() => onShare(reel)}
            aria-label="Partager ce reel"
            className="inline-flex size-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <Share2 className="size-[18px]" />
          </button>
        </div>
      </div>
    </article>
  );
}
