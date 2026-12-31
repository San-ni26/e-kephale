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
} from "lucide-react";
import { toast } from "sonner";

import { CommentsSheet } from "@/components/feed/comments-sheet";
import { PublishDialog } from "@/components/feed/publish-dialog";
import { ReelSlide } from "@/components/feed/reel-slide";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { formatFcfa } from "@/lib/geo";
import { formatCount, timeAgo } from "@/lib/format";
import type { FeedReel } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Feed() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [reels, setReels] = useState<FeedReel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [publishOpen, setPublishOpen] = useState(false);
  const [commentsReelId, setCommentsReelId] = useState<string | null>(null);

  const commentsReel = useMemo(
    () => reels.find((reel) => reel.id === commentsReelId) ?? null,
    [reels, commentsReelId],
  );
  const activeReel = reels[activeIndex] ?? null;

  const fetchReels = useCallback(async () => {
    try {
      const response = await fetch("/api/reels", { cache: "no-store" });
      const data = (await response.json().catch(() => null)) as
        | { reels?: FeedReel[]; error?: string }
        | null;
      if (!response.ok) {
        if (response.status !== 401) {
          setError(data?.error ?? "Impossible de charger le fil.");
        }
        return;
      }
      setReels(data?.reels ?? []);
      setActiveIndex(0);
    } catch {
      setError("Impossible de charger le fil. Vérifiez votre connexion.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadReels = useCallback(async () => {
    setLoading(true);
    setError(null);
    await fetchReels();
  }, [fetchReels]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/reels", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { reels?: FeedReel[]; error?: string }
          | null;
        if (cancelled) return;
        if (!response.ok) {
          if (response.status !== 401) {
            setError(data?.error ?? "Impossible de charger le fil.");
          }
          return;
        }
        setReels(data?.reels ?? []);
        setActiveIndex(0);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Impossible de charger le fil. Vérifiez votre connexion.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Track the reel currently visible in the snap container.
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
          }
        }
      },
      { root, threshold: [0.55, 0.8] },
    );
    slides.forEach((slide) => observer.observe(slide));
    return () => observer.disconnect();
  }, [reels.length, loading, error]);

  const handleLike = useCallback(
    async (reelId: string) => {
      const target = reels.find((reel) => reel.id === reelId);
      if (!target) return;
      const nextLiked = !target.liked;

      setReels((current) =>
        current.map((reel) =>
          reel.id === reelId
            ? {
                ...reel,
                liked: nextLiked,
                likeCount: Math.max(0, reel.likeCount + (nextLiked ? 1 : -1)),
              }
            : reel,
        ),
      );

      try {
        const response = await fetch(`/api/reels/${reelId}/like`, {
          method: "POST",
        });
        const data = (await response.json().catch(() => null)) as
          | { liked?: boolean; likeCount?: number }
          | null;
        if (!response.ok || !data) throw new Error("like failed");

        setReels((current) =>
          current.map((reel) =>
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
          ),
        );
      } catch {
        setReels((current) =>
          current.map((reel) =>
            reel.id === reelId
              ? {
                  ...reel,
                  liked: target.liked,
                  likeCount: target.likeCount,
                }
              : reel,
          ),
        );
        toast.error("Impossible d'enregistrer le like.");
      }
    },
    [reels],
  );

  const handleCommentAdded = useCallback((reelId: string) => {
    setReels((current) =>
      current.map((reel) =>
        reel.id === reelId
          ? { ...reel, commentCount: reel.commentCount + 1 }
          : reel,
      ),
    );
  }, []);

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
    setReels((current) => [reel, ...current]);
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

  return (
    <div className="flex h-full min-h-0 lg:justify-center lg:gap-8 lg:px-6 lg:py-3 xl:gap-12">
      {/* Vertical snap feed */}
      <section className="relative h-full w-full min-w-0 flex-1 lg:w-[min(420px,40vw)] lg:flex-none xl:w-[430px]">
        <div className="relative h-full overflow-hidden bg-black lg:rounded-[2rem] lg:border lg:border-border/70 lg:shadow-2xl lg:shadow-black/10">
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
                  total={reels.length}
                  active={index === activeIndex}
                  muted={muted}
                  onToggleMute={() => setMuted((value) => !value)}
                  onLike={handleLike}
                  onOpenComments={(target) => setCommentsReelId(target.id)}
                  onShare={handleShare}
                  onPublish={() => setPublishOpen(true)}
                />
              ))}
            </div>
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
