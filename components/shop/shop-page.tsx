"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  RefreshCw,
  Settings2,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";

import { formatCategory } from "@/components/map/business-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useRealtime } from "@/hooks/use-realtime";
import { MAX_BUSINESS_IMAGE_BYTES } from "@/lib/business-images";
import { formatFcfa } from "@/lib/geo";
import { IMAGE_TYPES } from "@/lib/image-upload";
import type { BusinessShop } from "@/lib/types";

interface BusinessImageView {
  profileImageUrl: string | null;
  coverImageUrl: string | null;
}

interface ShopResponse {
  business: BusinessShop & { ownerName?: string | null };
  error?: string;
}

function shopInitials(name: string): string {
  const parts = name
    .split(/[\s_-]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return "EK";
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function ShopPage({ businessId }: { businessId: string }) {
  const id = businessId;
  const router = useRouter();
  const [business, setBusiness] = useState<ShopResponse["business"] | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<
    "profile" | "cover" | null
  >(null);
  const [reloadKey, setReloadKey] = useState(0);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const profileInputRef = useRef<HTMLInputElement>(null);

  useRealtime(() => setReloadKey((value) => value + 1));

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetch(`/api/businesses/${id}`, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | ShopResponse
          | null;
        if (cancelled) return;
        if (!response.ok || !data?.business) {
          setError(data?.error ?? "Commerce introuvable.");
          return;
        }
        setBusiness(data.business);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Impossible de charger la boutique. Vérifiez votre connexion.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  async function handleChat() {
    if (!business) return;
    setChatLoading(true);
    try {
      const response = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: business.id }),
      });
      const data = (await response.json().catch(() => null)) as
        | { conversation?: { id: string }; error?: string }
        | null;
      if (!response.ok || !data?.conversation) {
        toast.error(data?.error ?? "Impossible d'ouvrir la discussion.");
        return;
      }
      router.push(`/messages?c=${data.conversation.id}`);
    } catch {
      toast.error("Impossible d'ouvrir la discussion.");
    } finally {
      setChatLoading(false);
    }
  }

  function applyImages(images: BusinessImageView) {
    setBusiness((current) =>
      current ? { ...current, ...images } : current,
    );
  }

  async function handleImageSelected(
    kind: "profile" | "cover",
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !business) return;
    if (file.type && !IMAGE_TYPES[file.type]) {
      toast.error("Formats acceptés : JPEG, PNG ou WebP.");
      return;
    }
    if (file.size > MAX_BUSINESS_IMAGE_BYTES) {
      toast.error("L'image dépasse la taille maximale autorisée (5 Mo).");
      return;
    }

    setUploadingKind(kind);
    try {
      const body = new FormData();
      body.append("image", file);
      const response = await fetch(
        `/api/commerce/businesses/${business.id}/images/${kind}`,
        { method: "POST", body },
      );
      const data = (await response.json().catch(() => null)) as
        | { images?: BusinessImageView; error?: string }
        | null;
      if (!response.ok || !data?.images) {
        toast.error(data?.error ?? "Impossible d'envoyer l'image.");
        return;
      }
      applyImages(data.images);
      toast.success(
        kind === "profile"
          ? "Photo de profil mise à jour."
          : "Bannière mise à jour.",
      );
    } catch {
      toast.error("Impossible d'envoyer l'image. Vérifiez votre connexion.");
    } finally {
      setUploadingKind(null);
    }
  }

  async function handleRemoveImage(kind: "profile" | "cover") {
    if (!business) return;
    setUploadingKind(kind);
    try {
      const response = await fetch(
        `/api/commerce/businesses/${business.id}/images/${kind}`,
        { method: "DELETE" },
      );
      const data = (await response.json().catch(() => null)) as
        | { images?: BusinessImageView; error?: string }
        | null;
      if (!response.ok || !data?.images) {
        toast.error(data?.error ?? "Impossible de retirer l'image.");
        return;
      }
      applyImages(data.images);
      toast.success(
        kind === "profile"
          ? "Photo de profil retirée."
          : "Bannière retirée.",
      );
    } catch {
      toast.error("Impossible de retirer l'image. Vérifiez votre connexion.");
    } finally {
      setUploadingKind(null);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement de la boutique…
      </div>
    );
  }

  if (error || !business) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm">{error ?? "Commerce introuvable."}</p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setError(null);
              setLoading(true);
              setReloadKey((value) => value + 1);
            }}
          >
            <RefreshCw />
            Réessayer
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <Link href="/carte">
              <ArrowLeft />
              Carte
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const availableProducts = business.products.filter(
    (product) => product.isAvailable,
  );
  const unavailableProducts = business.products.filter(
    (product) => !product.isAvailable,
  );
  const busy = uploadingKind !== null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6 lg:pt-8">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 text-muted-foreground hover:text-foreground"
            asChild
          >
            <Link href="/carte">
              <ArrowLeft />
              Carte des commerces
            </Link>
          </Button>
          {business.isOwner && (
            <span className="hidden items-center gap-1.5 rounded-full border border-border/70 px-3 py-1 text-[11px] text-muted-foreground sm:inline-flex">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Espace propriétaire
            </span>
          )}
        </div>

        <section className="overflow-hidden rounded-[28px] border border-border/70 bg-card shadow-sm">
          <div className="relative aspect-[16/9] min-h-44 w-full overflow-hidden bg-neutral-950 sm:aspect-[21/8] sm:min-h-60">
            {business.coverImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={business.coverImageUrl}
                alt={`Bannière de ${business.name}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 overflow-hidden bg-[#0a0a0a] text-white"
              >
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(255,255,255,0.16),transparent_42%),radial-gradient(circle_at_82%_75%,rgba(255,255,255,0.1),transparent_45%)]" />
                <div className="absolute inset-0 opacity-[0.14] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:44px_44px]" />
                <p className="absolute left-5 top-5 font-mono text-[10px] uppercase tracking-[0.3em] text-white/40 sm:left-8 sm:top-7">
                  e-Kephale · Boutique
                </p>
                <div className="absolute bottom-5 right-5 text-right sm:bottom-8 sm:right-10">
                  <p className="font-mono text-[10px] uppercase tracking-[0.35em] text-white/50">
                    {formatCategory(business.category)}
                  </p>
                  <p className="mt-1 text-4xl font-black tracking-tighter text-white/90 sm:text-6xl">
                    {shopInitials(business.name)}
                  </p>
                </div>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />

            {business.isOwner && (
              <div className="absolute right-3 top-3 flex items-center gap-2 sm:right-4 sm:top-4">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(event) =>
                    void handleImageSelected("cover", event)
                  }
                  disabled={busy}
                />
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-3 text-xs font-medium text-white backdrop-blur transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-60"
                >
                  {uploadingKind === "cover" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : business.coverImageUrl ? (
                    <Camera className="size-3.5" />
                  ) : (
                    <ImagePlus className="size-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {business.coverImageUrl
                      ? "Changer la bannière"
                      : "Ajouter une bannière"}
                  </span>
                  <span className="sm:hidden">Bannière</span>
                </button>
                {business.coverImageUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveImage("cover")}
                    disabled={busy}
                    aria-label="Retirer la bannière"
                    className="flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-60"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="relative px-4 pb-5 sm:px-8 sm:pb-7">
            <div className="-mt-12 flex items-end justify-between gap-3 sm:-mt-16">
              <div className="relative shrink-0">
                <div className="relative flex size-24 items-center justify-center overflow-hidden rounded-[26px] border-[5px] border-card bg-neutral-950 text-white shadow-xl sm:size-32 sm:rounded-[32px]">
                  {business.profileImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={business.profileImageUrl}
                      alt={`Photo de profil de ${business.name}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-2xl font-black tracking-tight sm:text-4xl">
                      {shopInitials(business.name)}
                    </span>
                  )}
                  {uploadingKind === "profile" && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/55">
                      <Loader2 className="size-5 animate-spin text-white" />
                    </span>
                  )}
                </div>

                {business.isOwner && (
                  <>
                    <input
                      ref={profileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) =>
                        void handleImageSelected("profile", event)
                      }
                      disabled={busy}
                    />
                    <button
                      type="button"
                      onClick={() => profileInputRef.current?.click()}
                      disabled={busy}
                      aria-label={
                        business.profileImageUrl
                          ? "Changer la photo de profil"
                          : "Ajouter une photo de profil"
                      }
                      className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-60 sm:size-9"
                    >
                      {uploadingKind === "profile" ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Camera className="size-3.5" />
                      )}
                    </button>
                    {business.profileImageUrl && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveImage("profile")}
                        disabled={busy}
                        aria-label="Retirer la photo de profil"
                        className="absolute -bottom-1 -left-1 flex size-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-60"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pb-1">
                {business.isOwner ? (
                  <Button className="rounded-full" asChild>
                    <Link href={`/commerce/${business.id}`}>
                      <Settings2 />
                      Gérer ma boutique
                    </Link>
                  </Button>
                ) : (
                  business.canChat && (
                    <Button
                      className="rounded-full"
                      onClick={() => void handleChat()}
                      disabled={chatLoading}
                    >
                      {chatLoading ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <MessageCircle />
                      )}
                      Discuter
                    </Button>
                  )
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="rounded-full text-[10px]">
                {formatCategory(business.category)}
              </Badge>
              {business.rating !== null && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border/70 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <Star className="size-3 fill-current" />
                  {business.rating.toFixed(1).replace(".", ",")}
                </span>
              )}
              {business.isActive ? (
                <Badge
                  variant="outline"
                  className="rounded-full border-emerald-500/30 text-[10px] text-emerald-700 dark:text-emerald-400"
                >
                  Ouverte
                </Badge>
              ) : (
                <Badge variant="outline" className="rounded-full text-[10px]">
                  En pause
                </Badge>
              )}
            </div>

            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-4xl">
              {business.name}
            </h1>
            {business.description && (
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                {business.description}
              </p>
            )}

            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              <div className="flex items-start gap-2.5 rounded-2xl border border-border/60 bg-muted/30 p-3">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Adresse
                  </p>
                  <p className="truncate text-xs font-medium">
                    {business.address
                      ? `${business.address}${business.city ? ` · ${business.city}` : ""}`
                      : business.city ?? "Non renseignée"}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 rounded-2xl border border-border/60 bg-muted/30 p-3">
                <Truck className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Livraison
                  </p>
                  <p className="text-xs font-medium">
                    {business.deliveryBilling === "AUTOMATIC"
                      ? `${formatFcfa(business.deliveryBaseFee)} + ${formatFcfa(business.deliveryFeePerKm)}/km`
                      : "Montant défini par le livreur"}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 rounded-2xl border border-border/60 bg-muted/30 p-3">
                <Package className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Catalogue
                  </p>
                  <p className="text-xs font-medium">
                    {availableProducts.length} produit
                    {availableProducts.length > 1 ? "s" : ""} en ligne
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
                Sélection
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight">
                Catalogue
              </h2>
            </div>
            <span className="rounded-full border border-border/70 px-3 py-1 font-mono text-[11px] text-muted-foreground">
              {String(availableProducts.length).padStart(2, "0")} produit
              {availableProducts.length > 1 ? "s" : ""}
            </span>
          </div>

          {business.products.length === 0 ? (
            <Card className="rounded-3xl border-dashed border-border/70 shadow-none">
              <CardContent className="flex flex-col items-center gap-2 py-14 text-center text-sm text-muted-foreground">
                <Package className="size-6" />
                Cette boutique n&apos;a pas encore publié de produit.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                {availableProducts.map((product) => (
                  <article
                    key={product.id}
                    className="group overflow-hidden rounded-3xl border border-border/70 bg-card transition duration-200 hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-lg"
                  >
                    {product.imageUrls[0] && (
                      <Link
                        href={`/produits/${product.id}`}
                        className="block overflow-hidden bg-muted"
                        aria-label={`Voir ${product.name}`}
                      >
                        <div className="aspect-[16/10]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={product.imageUrls[0]}
                            alt={product.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                        </div>
                      </Link>
                    )}
                    <div className="flex flex-col gap-3 p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-base font-semibold tracking-tight">
                            {product.name}
                          </p>
                          {product.category && (
                            <p className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                              {product.category}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-foreground px-2.5 py-1 font-mono text-xs font-semibold text-background">
                          {formatFcfa(product.price)}
                        </span>
                      </div>
                      {product.description && (
                        <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                          {product.description}
                        </p>
                      )}
                      <Button className="w-full rounded-full" asChild>
                        <Link href={`/produits/${product.id}`}>
                          <ShoppingBag />
                          Commander
                        </Link>
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
              {unavailableProducts.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">
                    Indisponibles actuellement
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {unavailableProducts.map((product) => (
                      <Card
                        key={product.id}
                        className="rounded-2xl border-dashed border-border/70 opacity-60 shadow-none"
                      >
                        <CardContent className="flex items-center justify-between gap-2 p-3 text-xs">
                          <span>{product.name}</span>
                          <span className="font-mono">
                            {formatFcfa(product.price)}
                          </span>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
