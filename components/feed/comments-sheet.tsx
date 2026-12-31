"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, MessageCircle, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { getInitials, timeAgo } from "@/lib/format";
import type { FeedReel, ReelComment } from "@/lib/types";

interface CommentsSheetProps {
  reel: FeedReel | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCommentAdded: (reelId: string) => void;
}

export function CommentsSheet({
  reel,
  open,
  onOpenChange,
  onCommentAdded,
}: CommentsSheetProps) {
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [posting, setPosting] = useState(false);

  const reelId = reel?.id ?? null;

  function handleOpenChange(next: boolean) {
    if (!next) {
      setComments([]);
      setLoading(true);
      setError(null);
      setContent("");
      setPosting(false);
    }
    onOpenChange(next);
  }

  useEffect(() => {
    if (!open || !reelId) return;
    let cancelled = false;

    fetch(`/api/reels/${reelId}/comments`, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { comments?: ReelComment[]; error?: string }
          | null;
        if (cancelled) return;
        if (!response.ok) {
          setError(data?.error ?? "Impossible de charger les commentaires.");
          setComments([]);
          return;
        }
        setComments(data?.comments ?? []);
      })
      .catch(() => {
        if (!cancelled) setError("Impossible de charger les commentaires.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, reelId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reelId) return;
    const trimmed = content.trim();
    if (!trimmed) return;

    setPosting(true);
    setError(null);
    try {
      const response = await fetch(`/api/reels/${reelId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: trimmed }),
      });
      const data = (await response.json().catch(() => null)) as
        | { comment?: ReelComment; error?: string }
        | null;

      if (!response.ok || !data?.comment) {
        setError(data?.error ?? "Impossible d'envoyer le commentaire.");
        return;
      }

      setComments((current) => [...current, data.comment!]);
      setContent("");
      onCommentAdded(reelId);
    } catch {
      setError("Impossible d'envoyer le commentaire.");
    } finally {
      setPosting(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto flex h-[min(84dvh,660px)] w-full max-w-2xl flex-col gap-0 rounded-t-3xl p-0"
      >
        <div className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-border" />
        <SheetHeader className="border-b border-border/60 px-5 pb-3 pt-3 text-left">
          <SheetTitle className="flex items-center gap-2 text-base">
            <MessageCircle className="size-4" />
            Commentaires
          </SheetTitle>
          <SheetDescription>
            {reel
              ? `${reel.commentCount} commentaire${reel.commentCount > 1 ? "s" : ""} sur le reel de ${reel.author.name}`
              : "Discussion autour de ce reel"}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Chargement des commentaires…
            </div>
          ) : comments.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <span className="flex size-11 items-center justify-center rounded-full bg-muted">
                <MessageCircle className="size-5 text-muted-foreground" />
              </span>
              <p className="text-sm font-medium">Aucun commentaire pour l&apos;instant</p>
              <p className="text-xs text-muted-foreground">
                Soyez le premier à réagir à ce reel.
              </p>
            </div>
          ) : (
            comments.map((comment) => (
              <div key={comment.id} className="flex gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">
                  {getInitials(comment.author.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-semibold">
                      {comment.isOwner ? "Vous" : comment.author.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {timeAgo(comment.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-5">
                    {comment.content}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-2 border-t border-border/60 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3"
        >
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex items-center gap-2">
            <Input
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Ajouter un commentaire…"
              maxLength={500}
              disabled={posting || loading}
              aria-label="Votre commentaire"
            />
            <Button
              type="submit"
              size="icon"
              disabled={posting || loading || !content.trim()}
              aria-label="Envoyer le commentaire"
              className="shrink-0"
            >
              {posting ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
