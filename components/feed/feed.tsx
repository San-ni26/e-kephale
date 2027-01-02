"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Film,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Share2,
  ShoppingBag,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { CommentsSheet } from "@/components/feed/comments-sheet";
import { PublishDialog } from "@/components/feed/publish-dialog";
import { ReelSlide } from "@/components/feed/reel-slide";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import {
  isCacheFresh,
  readCache,
  revalidateCache,
  writeCache,
  type RevalidateResult,
} from "@/lib/client-cache";
import { readIDBCache, writeIDBCache } from "@/lib/indexed-db-cache";
import { videoPreloader } from "@/lib/video-preloader";
import { useRealtime } from "@/hooks/use-realtime";
import { hasRealtimeEventSince, isRealtimeConnected } from "@/lib/realtime-client";
import { formatFcfa } from "@/lib/geo";
import { formatCount, timeAgo } from "@/lib/format";
import type { FeedReel } from "@/lib/types";
import { cn } from "@/lib/utils";

const FEED_STALE_MS = 45_000;
const SOUND_MUTED_KEY = "ekephale:reels-muted";

type FeedPayload = { reels: FeedReel[] };

function persistMuted(value: boolean) {
  try {
    if (value) window.localStorage.setItem(SOUND_MUTED_KEY, "1");
    else window.localStorage.removeItem(SOUND_MUTED_KEY);
  } catch {
    // Stockage indisponible (navigation privée) : la préférence reste en mémoire.
  }
}

export function Feed() {
  const { user } = useAuth();
  const cacheKey = `feed:${user?.id ?? "anonymous"}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const cachedFeed = readCache<FeedPayload>(cacheKey);
  const [reels, setReels] = useState<FeedReel[]>(
    () => cachedFeed?.data.reels ?? [],
  );
  const [loading, setLoading] = useState(() => !cachedFeed);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  // Son activé par défaut : la lecture démarre avec le son si le navigateur
  // l'autorise, sinon un repli muet propose « Activer le son ».
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(SOUND_MUTED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [commentsReelId, setCommentsReelId] = useState<string | null>(null);
  const reelsRef = useRef<FeedReel[]>(reels);

  const commentsReel = useMemo(
    () => reels.find((reel) => reel.id === commentsReelId) ?? null,
    [reels, commentsReelId],
  );
  const activeReel = reels[activeIndex] ?? null;

  const applyReels = useCallback((next: FeedReel[]) => {
    reelsRef.current = next;
    setReels(next);
    setActiveIndex((current) =>
      next.length === 0 ? 0 : Math.min(current, next.length - 1),
    );

    // Précharger les 3 premières vidéos
    if (next.length > 0) {
      next.slice(0, 3).forEach((reel, index) => {
        if (reel.videoUrl) {
          videoPreloader.preload(reel.videoUrl, index); // Priority: 0, 1, 2
        }
      });
    }
  }, []);

  const commitReels = useCallback(
    (next: FeedReel[]) => {
      reelsRef.current = next;
      setReels(next);
      writeCache<FeedPayload>(cacheKey, { reels: next }, null);
      
      // Sauvegarder aussi dans IndexedDB pour persistance
      void writeIDBCache(cacheKey, { reels: next }, null, 86400000); // 24h
    },
    [cacheKey],
  );

  const applyResult = useCallback(
    (result: RevalidateResult<FeedPayload>) => {
      if (result.ok) {
        applyReels(result.data.reels ?? []);
        setError(null);
      } else if (result.cached) {
        applyReels(result.cached.reels ?? []);
        setError(null);
      } else if (result.status !== 401) {
        setError(result.error ?? "Impossible de charger le fil.");
      }
      setLoading(false);
    },
    [applyReels],
  );

  // Cache mémoire + IndexedDB + revalidation ETag : au retour dans l'accueil,
  // le fil s'affiche immédiatement depuis le cache persistant.
  useEffect(() => {
    // Essayer d'abord le cache mémoire
    const entry = readCache<FeedPayload>(cacheKey);
    if (entry) {
      const connected = isRealtimeConnected();
      const changedSinceCache = hasRealtimeEventSince(["reels"], entry.updatedAt);
      if (!(connected && changedSinceCache)) {
        if (isCacheFresh(entry, FEED_STALE_MS)) {
          return;
        }
        // Flux temps réel connecté et aucun reel modifié depuis le cache :
        // aucune requête nécessaire au retour sur l'accueil.
        if (connected) {
          return;
        }
      }
    }

    let cancelled = false;

    // Essayer IndexedDB pour un chargement instantané
    void readIDBCache<FeedPayload>(cacheKey).then((idbEntry) => {
      if (cancelled) return;
      
      if (idbEntry && idbEntry.data.reels) {
        applyReels(idbEntry.data.reels);
        setLoading(false);
      }

      // Revalider en arrière-plan
      void revalidateCache<FeedPayload>(cacheKey, "/api/reels").then((result) => {
        if (cancelled) return;
        applyResult(result);
      });
    });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, applyResult, applyReels]);

  const loadReels = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await revalidateCache<FeedPayload>(cacheKey, "/api/reels");
    applyResult(result);
  }, [cacheKey, applyResult]);

  // Écouter les mises à jour temps réel des reels (nouveau reel, like, commentaire)
  useRealtime(
    (event) => {
      if (
        event.type !== "resync" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      // Recharger en arrière-plan sans spinner.
      void revalidateCache<FeedPayload>(cacheKey, "/api/reels").then((result) => {
        if (result.ok) {
          applyReels(result.data.reels ?? []);
        }
      });
    },
    ["reels"],
  );

  // Retour au premier plan : rattrape un éventuel reel modifié pendant que
  // l'onglet était masqué.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const entry = readCache<FeedPayload>(cacheKey);
      if (entry) {
        const connected = isRealtimeConnected();
        const changedSinceCache = hasRealtimeEventSince(
          ["reels"],
          entry.updatedAt,
        );
        if (!(connected && changedSinceCache)) {
          if (isCacheFresh(entry, FEED_STALE_MS)) return;
          if (connected) return;
        }
      }
      void revalidateCache<FeedPayload>(cacheKey, "/api/reels").then((result) => {
        if (result.ok) {
          applyReels(result.data.reels ?? []);
        }
      });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [cacheKey, applyReels]);

  // Track the reel currently visible and preload the next ones.
  useEffect(() => {
    const root = containerRef.current;
    if (!root || loading || error || reels.length === 0) return;

    const slides = Array.from(
      root.querySelectorAll<HTMLElement>("[data-reel-index]"),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            const index = Number(
              (entry.target as HTMLElement).dataset.reelIndex ?? "0",
            );
            setActiveIndex(index);

            // Précharger les 2 vidéos suivantes
            const nextReels = reels.slice(index + 1, index + 3);
            nextReels.forEach((reel, offset) => {
              if (reel.videoUrl) {
                videoPreloader.preload(reel.videoUrl, offset);
              }
            });
          }
        }
      },
      { root, threshold: [0.55, 0.8] },
    );
    slides.forEach((slide) => observer.observe(slide));
    return () => observer.disconnect();
  }, [reels.length, loading, error, reels]);

  const toggleMute = useCallback(() => {
    setAutoplayBlocked(false);
    setMuted((value) => {
      const next = !value;
      persistMuted(next);
      return next;
    });
  }, []);

  const enableSound = useCallback(() => {
    persistMuted(false);
    setAutoplayBlocked(false);
    setMuted(false);
  }, []);

  const handleAutoplayBlocked = useCallback(() => {
    setAutoplayBlocked(true);
    setMuted(true);
  }, []);

  const handleLike = useCallback(
    async (reelId: string) => {
      const target = reelsRef.current.find((reel) => reel.id === reelId);
      if (!target) return;
      const nextLiked = !target.liked;
      const optimistic = reelsRef.current.map((reel) =>
        reel.id === reelId
          ? {
              ...reel,
              liked: nextLiked,
              likeCount: Math.max(0, reel.likeCount + (nextLiked ? 1 : -1)),
            }
          : reel,
      );
      commitReels(optimistic);

      try {
        const response = await fetch(`/api/reels/${reelId}/like`, {
          method: "POST",
        });
        const data = (await response.json().catch(() => null)) as
          | { liked?: boolean; likeCount?: number }
          | null;
        if (!response.ok || !data) throw new Error("like failed");

        const confirmed = reelsRef.current.map((reel) =>
          reel.id === reelId
            ? {
                ...reel,
                liked: Boolean(data.liked),
                likeCount:
                  typeof data.likeCount === "number"
                    ? data.likeCount
                    : reel.likeCount,
              }
            : reel,
        );
        commitReels(confirmed);
      } catch {
        const reverted = reelsRef.current.map((reel) =>
          reel.id === reelId
            ? {
                ...reel,
                liked: target.liked,
                likeCount: target.likeCount,
              }
            : reel,
        );
        commitReels(reverted);
        toast.error("Impossible d'enregistrer le like.");
      }
    },
    [commitReels],
  );

  const handleCommentAdded = useCallback(
    (reelId: string) => {
      const next = reelsRef.current.map((reel) =>
        reel.id === reelId
          ? { ...reel, commentCount: reel.commentCount + 1 }
          : reel,
      );
      commitReels(next);
    },
    [commitReels],
  );

  async function handleShare(reel: FeedReel) {
    const text = reel.caption
      ? `${reel.caption} — sur e-Kephale`
      : "Découvrez ce reel sur e-Kephale";
    const url = `${window.location.origin}/`;
    const shareNavigator = navigator as Navigator & {
      share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
    };

    try {
      if (typeof shareNavigator.share === "function") {
        await shareNavigator.share({ title: "e-Kephale", text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast.success("Lien copié dans le presse-papiers");
    } catch (shareError) {
      if ((shareError as DOMException)?.name !== "AbortError") {
        toast.error("Partage indisponible sur cet appareil.");
      }
    }
  }

  function handlePublished(reel: FeedReel) {
    commitReels([reel, ...reelsRef.current]);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      containerRef.current?.scrollTo({ top: 0, behavior: "auto" });
    });
  }

  function scrollToReel(index: number) {
    const root = containerRef.current;
    if (!root) return;
    root.scrollTo({ top: root.clientHeight * index, behavior: "smooth" });
  }

  // Lien profond depuis une notification push : ?reel=<id>.
  const deepLinkReelHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkReelHandledRef.current || loading || error || reels.length === 0) {
      return;
    }
    const requested = new URLSearchParams(window.location.search).get("reel");
    if (!requested) {
      deepLinkReelHandledRef.current = true;
      return;
    }
    const index = reels.findIndex((reel) => reel.id === requested);
    if (index < 0) return;
    deepLinkReelHandledRef.current = true;
    setActiveIndex(index);
    requestAnimationFrame(() => {
      const root = containerRef.current;
      if (root) {
        root.scrollTo({ top: root.clientHeight * index, behavior: "auto" });
      }
    });
  }, [loading, error, reels]);

  return (
    <div className="flex h-full min-h-0 lg:justify-center lg:gap-8 lg:px-6 lg:py-3 xl:gap-12">
      {/* Vertical snap feed */}
      <section className="relative h-full w-full min-w-0 flex-1 lg:w-[min(420px,40vw)] lg:flex-none xl:w-[430px]">
        <div
          className="relative h-full overflow-hidden bg-black lg:rounded-[2rem] lg:border lg:border-border/70 lg:shadow-2xl lg:shadow-black/10"
          onPointerDownCapture={() => {
            if (autoplayBlocked) enableSound();
          }}
        >
          {loading ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-white/70">
              <Loader2 className="size-6 animate-spin" />
              <p className="text-xs">Chargement du fil…</p>
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-white">
              <p className="text-sm">{error}</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void loadReels()}
              >
                <RefreshCw />
                Réessayer
              </Button>
            </div>
          ) : reels.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-white">
              <span className="flex size-12 items-center justify-center rounded-full border border-white/15 bg-white/10">
                <Film className="size-5" />
              </span>
              <p className="text-sm font-medium">Aucun reel pour le moment</p>
              <p className="max-w-[240px] text-xs text-white/65">
                Partagez le premier moment de votre commerce ou de votre
                quartier.
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setPublishOpen(true)}
              >
                <Plus />
                Publier un reel
              </Button>
            </div>
          ) : (
            <div
              ref={containerRef}
              className="no-scrollbar h-full snap-y snap-mandatory overflow-y-auto overscroll-contain"
            >
              {reels.map((reel, index) => (
                <ReelSlide
                  key={reel.id}
                  reel={reel}
                  index={index}
                  active={index === activeIndex}
                  shouldLoad={Math.abs(index - activeIndex) <= 1}
                  muted={muted}
                  onToggleMute={toggleMute}
                  onAutoplayBlocked={handleAutoplayBlocked}
                  onLike={handleLike}
                  onOpenComments={(target) => setCommentsReelId(target.id)}
                  onShare={handleShare}
                  onPublish={() => setPublishOpen(true)}
                />
              ))}
            </div>
          )}

          {!loading && !error && reels.length > 0 && autoplayBlocked && (
            <button
              type="button"
              onClick={enableSound}
              className="absolute left-1/2 top-[calc(env(safe-area-inset-top)+4.5rem)] z-30 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/20 bg-black/70 px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition hover:bg-black/85 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <Volume2 className="size-4" />
              Activer le son
            </button>
          )}
        </div>
      </section>

      {/* Desktop side panel */}
      <aside className="hidden h-full w-[340px] shrink-0 flex-col py-2 xl:w-[380px] lg:flex">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Pour vous
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">
              Le fil e-Kephale
            </h1>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Les commerces et les créateurs qui font vivre votre ville.
            </p>
          </div>
          <Button
            size="sm"
            className="mt-1 shrink-0"
            onClick={() => setPublishOpen(true)}
          >
            <Plus />
            Publier
          </Button>
        </div>

        {activeReel && (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/70 p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                Reel en cours
              </span>
              <span className="font-mono text-[10px] text-muted-foreground">
                {String(activeIndex + 1).padStart(2, "0")} /{" "}
                {String(reels.length).padStart(2, "0")}
              </span>
            </div>

            <div className="mt-3 flex items-center gap-2.5">
              <UserAvatar
                name={activeReel.author.name}
                src={activeReel.author.profileImageUrl}
                className="size-9 text-[11px]"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {activeReel.author.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {timeAgo(activeReel.createdAt)}
                </p>
              </div>
            </div>

            {activeReel.caption && (
              <p className="mt-3 text-sm leading-6 text-foreground/90">
                {activeReel.caption}
              </p>
            )}

            {activeReel.location && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin className="size-3.5" />
                {activeReel.location}
              </p>
            )}

            {activeReel.product && (
              <Button
                asChild
                className="mt-3 w-full justify-between"
                size="sm"
              >
                <Link href={`/produits/${activeReel.product.id}`}>
                  <span className="flex min-w-0 items-center gap-2">
                    <ShoppingBag className="size-4 shrink-0" />
                    <span className="truncate">
                      Commander · {activeReel.product.name}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] opacity-80">
                    {formatFcfa(activeReel.product.price)}
                  </span>
                </Link>
              </Button>
            )}

            <div className="mt-4 flex items-center gap-2 border-t border-border/60 pt-3">
              <Button
                size="sm"
                variant={activeReel.liked ? "default" : "outline"}
                className="flex-1"
                onClick={() => void handleLike(activeReel.id)}
                aria-pressed={activeReel.liked}
              >
                <Heart
                  className={cn("size-4", activeReel.liked && "fill-current")}
                />
                {formatCount(activeReel.likeCount)}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                onClick={() => setCommentsReelId(activeReel.id)}
              >
                <MessageCircle className="size-4" />
                {formatCount(activeReel.commentCount)}
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="shrink-0"
                onClick={() => void handleShare(activeReel)}
                aria-label="Partager ce reel"
              >
                <Share2 className="size-4" />
              </Button>
            </div>
          </div>
        )}

        <div className="mt-5 flex min-h-0 flex-1 flex-col">
          <p className="px-1 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            Dans le fil
          </p>
          <div className="no-scrollbar mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {reels.map((reel, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={reel.id}
                  type="button"
                  onClick={() => scrollToReel(index)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "bg-muted" : "hover:bg-muted/60",
                  )}
                >
                  <span className="w-5 shrink-0 font-mono text-[10px] text-muted-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <UserAvatar
                    name={reel.author.name}
                    src={reel.author.profileImageUrl}
                    className={cn(
                      "size-8 text-[10px] font-semibold",
                      active ? "" : "bg-muted text-foreground",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {reel.author.name}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {reel.caption ?? "Sans légende"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
                    <Heart
                      className={cn("size-3", reel.liked && "fill-current")}
                    />
                    {reel.likeCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        onPublished={handlePublished}
      />
      <CommentsSheet
        reel={commentsReel}
        open={commentsReelId !== null}
        onOpenChange={(open) => {
          if (!open) setCommentsReelId(null);
        }}
        onCommentAdded={handleCommentAdded}
      />
    </div>
  );
}
