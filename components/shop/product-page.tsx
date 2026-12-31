"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Settings2,
  ShoppingBag,
  Store,
} from "lucide-react";
import { toast } from "sonner";

import { formatCategory } from "@/components/map/business-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useRealtime } from "@/hooks/use-realtime";
import { addToCart } from "@/lib/cart-store";
import { formatFcfa } from "@/lib/geo";
import type { Business, ProductSummary } from "@/lib/types";

interface ProductResponse {
  product: ProductSummary & { business: Business };
  isOwner: boolean;
  canOrder: boolean;
  error?: string;
}

export function ProductPage({ productId }: { productId: string }) {
  const id = productId;
  const router = useRouter();
  const [data, setData] = useState<ProductResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [chatLoading, setChatLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useRealtime(() => setReloadKey((value) => value + 1));

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetch(`/api/products/${id}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as
          | ProductResponse
          | null;
        if (cancelled) return;
        if (!response.ok || !payload?.product) {
          setError(payload?.error ?? "Produit introuvable.");
          return;
        }
        setData(payload);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Impossible de charger le produit. Vérifiez votre connexion.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  function handleAdd(redirect: boolean) {
    if (!data) return;
    const business = data.product.business;
    const result = addToCart(
      {
        productId: data.product.id,
        name: data.product.name,
        price: data.product.price,
        businessId: business.id,
        businessName: business.name,
      },
      quantity,
    );
    if (result.replaced) {
      toast.info(
        `Votre panier a été remplacé par les produits de ${business.name} (une commande = une boutique).`,
        { duration: 5000 },
      );
    } else {
      toast.success(
        `${quantity} × ${data.product.name} ajouté${quantity > 1 ? "s" : ""} au panier.`,
      );
    }
    if (redirect) router.push("/panier");
  }

  async function handleChat() {
    if (!data) return;
    setChatLoading(true);
    try {
      const response = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: data.product.business.id }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { conversation?: { id: string }; error?: string }
        | null;
      if (!response.ok || !payload?.conversation) {
        toast.error(payload?.error ?? "Impossible d'ouvrir la discussion.");
        return;
      }
      router.push(`/messages?c=${payload.conversation.id}`);
    } catch {
      toast.error("Impossible d'ouvrir la discussion.");
    } finally {
      setChatLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement du produit…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm">{error ?? "Produit introuvable."}</p>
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
            <Link href="/">Retour au fil</Link>
          </Button>
        </div>
      </div>
    );
  }

  const { product, isOwner, canOrder } = data;
  const business = product.business;
  const images = product.imageUrls;
  const activeImageIndex =
    images.length > 0 ? Math.min(activeImage, images.length - 1) : 0;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <Button variant="ghost" size="sm" className="-ml-2" asChild>
          <Link href={`/boutiques/${business.id}`}>
            <ArrowLeft />
            {business.name}
          </Link>
        </Button>

        <Card className="border-border/70 shadow-none">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="rounded-full text-[10px]">
                {product.category || formatCategory(business.category)}
              </Badge>
              {!product.isAvailable && (
                <Badge variant="outline" className="rounded-full text-[10px]">
                  Indisponible
                </Badge>
              )}
              {!business.isActive && (
                <Badge variant="outline" className="rounded-full text-[10px]">
                  Boutique en pause
                </Badge>
              )}
            </div>
            <CardTitle className="mt-2 flex items-start gap-2 text-2xl">
              <Package className="mt-1 size-5 shrink-0" />
              {product.name}
            </CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <Link
                href={`/boutiques/${business.id}`}
                className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
              >
                <Store className="size-3.5" />
                {business.name}
              </Link>
              {business.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" />
                  {business.address}
                  {business.city ? ` · ${business.city}` : ""}
                </span>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {images.length > 0 && (
              <div className="space-y-2">
                <div className="aspect-[16/10] overflow-hidden rounded-xl border border-border/70 bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={images[activeImageIndex]}
                    alt={`${product.name} — image ${activeImageIndex + 1}`}
                    className="h-full w-full object-contain"
                  />
                </div>
                {images.length > 1 && (
                  <div className="grid grid-cols-4 gap-2">
                    {images.map((url, index) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => setActiveImage(index)}
                        aria-label={`Afficher l'image ${index + 1}`}
                        aria-pressed={index === activeImageIndex}
                        className={`aspect-square overflow-hidden rounded-lg border bg-muted transition-opacity ${
                          index === activeImageIndex
                            ? "border-primary ring-2 ring-primary/30"
                            : "border-border/70 opacity-75 hover:opacity-100"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {product.description && (
              <p className="text-sm leading-6 text-foreground/85">
                {product.description}
              </p>
            )}
            <div className="flex align-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tracking-tight">
                {formatFcfa(product.price)}
              </span>
              <span className="text-xs text-muted-foreground">
                / unité
              </span>
            </div>
            <p className="rounded-xl border border-border/70 bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
              Livraison :{" "}
              {business.deliveryBilling === "AUTOMATIC"
                ? `frais automatiques selon la distance (${formatFcfa(business.deliveryBaseFee)} + ${formatFcfa(business.deliveryFeePerKm)}/km).`
                : "montant défini manuellement par le livreur à la prise en charge."}
            </p>

            {isOwner ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Vous êtes le propriétaire de cette boutique : ce produit est
                  visible dans votre espace commercial.
                </p>
                <Button variant="outline" asChild>
                  <Link href={`/commerce/${business.id}`}>
                    <Settings2 />
                    Gérer le produit et la boutique
                  </Link>
                </Button>
              </div>
            ) : canOrder ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 rounded-full border border-border p-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 rounded-full"
                      onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                      aria-label="Diminuer la quantité"
                      disabled={quantity <= 1}
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <span className="w-8 text-center font-mono text-sm font-semibold">
                      {quantity}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 rounded-full"
                      onClick={() =>
                        setQuantity((value) => Math.min(99, value + 1))
                      }
                      aria-label="Augmenter la quantité"
                      disabled={quantity >= 99}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </div>
                  <span className="font-mono text-sm text-muted-foreground">
                    Total : {formatFcfa(product.price * quantity)}
                  </span>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    className="flex-1"
                    onClick={() => handleAdd(true)}
                  >
                    <ShoppingBag />
                    Passer la commande
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => handleAdd(false)}
                  >
                    <Plus />
                    Ajouter au panier
                  </Button>
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Check className="size-3.5" />
                  Vous pourrez vérifier le panier, l&apos;adresse et les frais
                  avant de confirmer.
                </p>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                Ce produit n&apos;est pas commandable pour le moment.
              </p>
            )}

            {!isOwner && business.canChat && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleChat()}
                disabled={chatLoading}
              >
                {chatLoading ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <MessageCircle />
                )}
                Discuter avec {business.name}
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
