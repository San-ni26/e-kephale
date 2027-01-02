"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ImagePlus, Loader2, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatFcfa } from "@/lib/geo";
import type { FeedReel, OwnedProduct } from "@/lib/types";
import { captureVideoPoster } from "@/lib/video-poster";

const MAX_BYTES = 30 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

interface PublishDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished: (reel: FeedReel) => void;
}

export function PublishDialog({
  open,
  onOpenChange,
  onPublished,
}: PublishDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const posterRequestRef = useRef(0);
  const { user } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState("");
  const [productId, setProductId] = useState("none");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const productsQuery = useCachedQuery<{ products: OwnedProduct[] }>(
    `commerce:products:${user?.id ?? "anonymous"}`,
    open ? "/api/commerce/products" : null,
    {
      enabled: open,
      staleMs: 30_000,
      realtimeTypes: ["products"],
    },
  );
  const products = productsQuery.data?.products ?? [];

  // Revoke object URLs when they change or unmount.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (posterPreviewUrl) URL.revokeObjectURL(posterPreviewUrl);
    };
  }, [posterPreviewUrl]);

  function clearSelectedFile() {
    posterRequestRef.current += 1;
    setFile(null);
    setPreviewUrl(null);
    setPosterFile(null);
    setPosterPreviewUrl(null);
  }

  // Reset the form when the dialog closes.
  useEffect(() => {
    if (open) return;
    const timer = window.setTimeout(() => {
      clearSelectedFile();
      setCaption("");
      setLocation("");
      setProductId("none");
      setError(null);
      setSubmitting(false);
      if (inputRef.current) inputRef.current.value = "";
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open]);

  function handleFile(nextFile: File | null) {
    setError(null);
    posterRequestRef.current += 1;
    const requestId = posterRequestRef.current;
    if (!nextFile) {
      clearSelectedFile();
      return;
    }
    if (!ALLOWED_TYPES.has(nextFile.type)) {
      setError("Format vidéo non autorisé. Utilisez MP4, MOV ou WebM.");
      clearSelectedFile();
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (nextFile.size > MAX_BYTES) {
      setError("La vidéo dépasse 30 Mo. Choisissez un fichier plus léger.");
      clearSelectedFile();
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFile(nextFile);
    setPreviewUrl(URL.createObjectURL(nextFile));
    setPosterFile(null);
    setPosterPreviewUrl(null);

    // Génère la miniature immédiatement pour l'aperçu et l'upload.
    void captureVideoPoster(nextFile).then((poster) => {
      if (requestId !== posterRequestRef.current || !poster) return;
      setPosterFile(poster);
      setPosterPreviewUrl(URL.createObjectURL(poster));
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!file) {
      setError("Sélectionnez une vidéo à publier.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("video", file);
      if (posterFile) {
        formData.append("poster", posterFile, posterFile.name);
      }
      formData.append("caption", caption.trim());
      formData.append("location", location.trim());
      if (productId && productId !== "none") {
        formData.append("productId", productId);
      }

      const response = await fetch("/api/reels/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json().catch(() => null)) as
        | { reel?: FeedReel; error?: string }
        | null;

      if (!response.ok || !data?.reel) {
        setError(data?.error ?? "Publication impossible. Réessayez.");
        return;
      }

      onPublished(data.reel);
      toast.success("Votre reel est en ligne !");
      onOpenChange(false);
    } catch {
      setError("Publication impossible. Vérifiez votre réseau et réessayez.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={submitting ? () => undefined : onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Publier un reel</DialogTitle>
          <DialogDescription>
            Partagez un moment de votre commerce ou de votre quotidien. Vidéo
            verticale conseillée, 30 Mo maximum.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="reel-video">Vidéo</Label>
            <input
              ref={inputRef}
              id="reel-video"
              name="video"
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="sr-only"
              onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
              disabled={submitting}
            />

            {previewUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-border bg-black">
                <video
                  src={previewUrl}
                  poster={posterPreviewUrl ?? undefined}
                  className="mx-auto max-h-64 w-full object-contain"
                  muted
                  controls
                  playsInline
                  preload="metadata"
                />
                <button
                  type="button"
                  onClick={() => {
                    clearSelectedFile();
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                  disabled={submitting}
                  className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-50"
                  aria-label="Retirer la vidéo"
                >
                  <X className="size-4" />
                </button>
                <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black/80 px-3 py-2 text-[11px] text-white/80">
                  <span className="truncate">{file?.name}</span>
                  <span className="shrink-0 font-mono">
                    {file ? formatSize(file.size) : ""}
                  </span>
                </div>
              </div>
            ) : (
              <label
                htmlFor="reel-video"
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center transition-colors hover:border-foreground/30 hover:bg-muted/60 focus-within:ring-2 focus-within:ring-ring"
              >
                <span className="flex size-10 items-center justify-center rounded-full border border-border bg-background">
                  <UploadCloud className="size-5" />
                </span>
                <span className="text-sm font-medium">
                  Choisir une vidéo
                </span>
                <span className="text-xs text-muted-foreground">
                  MP4, MOV ou WebM · 30 Mo max
                </span>
              </label>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="reel-caption">Légende</Label>
            <Textarea
              id="reel-caption"
              name="caption"
              placeholder="Présentez votre commerce, votre nouveauté…"
              maxLength={300}
              rows={3}
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              disabled={submitting}
              className="resize-none"
            />
            <p className="text-right font-mono text-[10px] text-muted-foreground">
              {caption.length}/300
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="reel-location">Lieu (optionnel)</Label>
            <Input
              id="reel-location"
              name="location"
              placeholder="Ex. Hamdallaye, Bamako"
              maxLength={80}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              disabled={submitting}
            />
          </div>

          {products.length > 0 && (
            <div className="space-y-2">
              <Label>Produit associé (optionnel)</Label>
              <Select
                value={productId}
                onValueChange={setProductId}
                disabled={submitting}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Aucun produit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Aucun produit</SelectItem>
                  {products.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} · {formatFcfa(product.price)} ·{" "}
                      {product.business.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Affiche un bouton « Passer la commande » sur la vidéo, qui
                renvoie vers la page du produit.
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={submitting || !file}>
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" />
                  Publication…
                </>
              ) : (
                <>
                  <ImagePlus />
                  Publier
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
