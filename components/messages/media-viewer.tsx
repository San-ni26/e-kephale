"use client";

import type { KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMessageTime } from "@/lib/format";
import { thumbnailUrl } from "@/lib/thumbnails";

export interface MediaViewerItem {
  id: string;
  kind: "IMAGE" | "VIDEO";
  url: string;
  posterUrl?: string | null;
  senderName: string;
  createdAt: string;
  isMine: boolean;
}

interface MediaViewerProps {
  items: MediaViewerItem[];
  activeId: string | null;
  onActiveIdChange: (id: string) => void;
  onOpenChange: (open: boolean) => void;
}

/**
 * Visionneuse intégrée à la discussion : affiche photos et vidéos en plein
 * écran par-dessus le fil (sans changer de page ni quitter la conversation),
 * avec navigation entre les médias et fermeture par Échap, clic sur le fond
 * ou bouton dédié.
 */
export function MediaViewer({
  items,
  activeId,
  onActiveIdChange,
  onOpenChange,
}: MediaViewerProps) {
  const activeIndex = activeId
    ? items.findIndex((item) => item.id === activeId)
    : -1;
  const activeItem = activeIndex >= 0 ? items[activeIndex] : undefined;
  const open = Boolean(activeItem);

  function showOffset(offset: number) {
    if (items.length < 2 || activeIndex < 0) return;
    const nextIndex = (activeIndex + offset + items.length) % items.length;
    const next = items[nextIndex];
    if (next) onActiveIdChange(next.id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (items.length < 2) return;
    if (event.target instanceof HTMLVideoElement) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showOffset(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      showOffset(1);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onKeyDown={handleKeyDown}
        className="flex h-[100dvh] max-h-[100dvh] w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-black p-0 text-white shadow-2xl outline-none sm:h-[86dvh] sm:max-h-[86dvh] sm:w-[min(94vw,1040px)] sm:max-w-none sm:rounded-2xl sm:border sm:border-white/10"
      >
        <DialogTitle className="sr-only">Aperçu du média</DialogTitle>
        <DialogDescription className="sr-only">
          Photo ou vidéo envoyée dans la discussion. Utilisez Échap pour
          fermer.
        </DialogDescription>

        {activeItem && (
          <>
            <header className="flex shrink-0 items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {activeItem.isMine ? "Vous" : activeItem.senderName}
                </p>
                <p className="text-[11px] text-white/60">
                  {activeItem.kind === "IMAGE" ? "Photo" : "Vidéo"} ·{" "}
                  {formatMessageTime(activeItem.createdAt)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {items.length > 1 && (
                  <span className="text-xs tabular-nums text-white/60">
                    {activeIndex + 1} / {items.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Fermer l'aperçu"
                  className="flex size-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  <X className="size-4" />
                </button>
              </div>
            </header>

            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black px-2 pb-3 sm:px-4 sm:pb-4">
              {activeItem.kind === "IMAGE" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={activeItem.id}
                  src={thumbnailUrl(activeItem.url, 1280) ?? activeItem.url}
                  alt="Photo envoyée"
                  loading="eager"
                  decoding="async"
                  className="max-h-full max-w-full rounded-lg object-contain select-none"
                />
              ) : (
                <video
                  key={activeItem.id}
                  src={activeItem.url}
                  poster={
                    activeItem.posterUrl
                      ? thumbnailUrl(activeItem.posterUrl, 1280) ??
                        activeItem.posterUrl
                      : undefined
                  }
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-full w-full max-w-4xl rounded-lg bg-black"
                />
              )}

              {items.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => showOffset(-1)}
                    aria-label="Média précédent"
                    className="absolute left-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:left-3"
                  >
                    <ChevronLeft className="size-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => showOffset(1)}
                    aria-label="Média suivant"
                    className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:right-3"
                  >
                    <ChevronRight className="size-5" />
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
