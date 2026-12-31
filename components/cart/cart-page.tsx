"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requestCurrentPosition } from "@/lib/browser-geo";
import {
  cartCount,
  cartSubtotal,
  clearCart,
  removeFromCart,
  setCartQuantity,
  useCart,
} from "@/lib/cart-store";
import {
  computeAutomaticDeliveryFee,
  formatFcfa,
  formatKm,
  haversineKm,
  type Coordinates,
} from "@/lib/geo";
import { isActiveOrderStatus } from "@/lib/order-status";
import type { BusinessShop, OrderView } from "@/lib/types";

export function CartPage() {
  const router = useRouter();
  const { user } = useAuth();
  const cart = useCart();
  const [shop, setShop] = useState<BusinessShop | null>(null);
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [note, setNote] = useState("");
  const [position, setPosition] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeOrders, setActiveOrders] = useState<OrderView[]>([]);

  const businessId = cart[0]?.businessId ?? null;
  const businessName = cart[0]?.businessName ?? "";
  const count = cartCount(cart);
  const subtotal = cartSubtotal(cart);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    fetch(`/api/businesses/${businessId}`, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { business?: BusinessShop; error?: string }
          | null;
        if (cancelled) return;
        if (response.ok && data?.business) {
          setShop(data.business);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/orders", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json().catch(() => null)) as
          | { orders?: OrderView[] }
          | null;
        if (!cancelled && data?.orders) {
          setActiveOrders(data.orders.filter((order) => isActiveOrderStatus(order.status)));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const currentShop = shop && shop.id === businessId ? shop : null;
  const distanceKm =
    currentShop && position
      ? haversineKm(
          { latitude: currentShop.latitude, longitude: currentShop.longitude },
          position,
        )
      : null;
  const estimatedFee =
    currentShop &&
    distanceKm !== null &&
    currentShop.deliveryBilling === "AUTOMATIC"
      ? computeAutomaticDeliveryFee(
          {
            deliveryBaseFee: currentShop.deliveryBaseFee,
            deliveryFeePerKm: currentShop.deliveryFeePerKm,
          },
          distanceKm,
        )
      : null;

  async function handleLocate() {
    setLocating(true);
    setError(null);
    try {
      const point = await requestCurrentPosition();
      setPosition(point);
      toast.success("Position de livraison enregistrée.");
    } catch (locateError) {
      setError((locateError as Error).message);
    } finally {
      setLocating(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!position) {
      setError(
        "Indiquez votre position de livraison avec le bouton « Me localiser ».",
      );
      return;
    }
    if (cart.length === 0) {
      setError("Votre panier est vide.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          deliveryAddress: address,
          deliveryCity: city || null,
          deliveryPhone: phone,
          deliveryNote: note || null,
          latitude: position.latitude,
          longitude: position.longitude,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | { order?: OrderView; error?: string }
        | null;
      if (!response.ok || !data?.order) {
        setError(data?.error ?? "Impossible de passer la commande.");
        return;
      }
      clearCart();
      toast.success(
        `Commande ${data.order.reference} envoyée aux livreurs !`,
        { duration: 6000 },
      );
      router.push("/commandes");
    } catch {
      setError("Impossible de passer la commande. Vérifiez votre connexion.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Commande
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <ShoppingBag className="size-6" />
              Mon panier
              {count > 0 && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {count}
                </span>
              )}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Vérifiez vos articles, indiquez votre adresse et commandez.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/commandes">
              <Truck />
              Mes commandes
            </Link>
          </Button>
        </div>

        {activeOrders.length > 0 && (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 text-xs">
            <p className="font-medium">
              {activeOrders.length} commande(s) en cours de livraison
            </p>
            <p className="mt-0.5 text-muted-foreground">
              Suivez leur avancement et confirmez la réception dans{" "}
              <Link href="/commandes" className="font-medium underline">
                Mes commandes
              </Link>
              .
            </p>
          </div>
        )}

        {cart.length === 0 ? (
          <Card className="border-dashed border-border/70 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                <ShoppingBag className="size-5" />
              </span>
              <div>
                <p className="text-sm font-medium">Votre panier est vide</p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  Parcourez les reels ou la carte pour découvrir les produits
                  des commerces près de vous.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild>
                  <Link href="/">Découvrir le fil</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/carte">Voir la carte</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
            <div className="space-y-3">
              <Card className="border-border/70 shadow-none">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Store className="size-4" />
                      <Link
                        href={`/boutiques/${businessId}`}
                        className="hover:underline"
                      >
                        {businessName}
                      </Link>
                    </CardTitle>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground"
                      onClick={() => clearCart()}
                    >
                      Vider
                    </Button>
                  </div>
                  <CardDescription>
                    Une commande regroupe les produits d&apos;une seule boutique.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {cart.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center gap-3 rounded-xl border border-border/60 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/produits/${item.productId}`}
                          className="block truncate text-sm font-medium hover:underline"
                        >
                          {item.name}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          {formatFcfa(item.price)} × {item.quantity}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="outline"
                          className="size-8"
                          onClick={() =>
                            setCartQuantity(item.productId, item.quantity - 1)
                          }
                          aria-label={`Retirer un ${item.name}`}
                        >
                          <Minus className="size-3.5" />
                        </Button>
                        <span className="w-7 text-center font-mono text-xs font-semibold">
                          {item.quantity}
                        </span>
                        <Button
                          size="icon"
                          variant="outline"
                          className="size-8"
                          onClick={() =>
                            setCartQuantity(item.productId, item.quantity + 1)
                          }
                          aria-label={`Ajouter un ${item.name}`}
                        >
                          <Plus className="size-3.5" />
                        </Button>
                      </div>
                      <span className="hidden w-24 shrink-0 text-right font-mono text-xs font-semibold sm:block">
                        {formatFcfa(item.price * item.quantity)}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => removeFromCart(item.productId)}
                        aria-label={`Supprimer ${item.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card className="border-border/70 shadow-none">
                <CardContent className="space-y-2 p-4 text-sm">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Sous-total ({count} article{count > 1 ? "s" : ""})</span>
                    <span className="font-mono text-foreground">
                      {formatFcfa(subtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>
                      Livraison{" "}
                      {currentShop && (
                        <span className="text-[11px]">
                          ({currentShop.deliveryBilling === "AUTOMATIC"
                            ? "automatique"
                            : "manuelle"})
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-foreground">
                      {!currentShop ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : currentShop.deliveryBilling === "MANUAL" ? (
                        "À définir"
                      ) : distanceKm === null ? (
                        "Indiquez votre position"
                      ) : (
                        formatFcfa(estimatedFee ?? 0)
                      )}
                    </span>
                  </div>
                  {currentShop && distanceKm !== null && (
                    <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <MapPin className="size-3" />
                      Boutique ↔ vous : {formatKm(distanceKm)}
                    </p>
                  )}
                  {currentShop?.deliveryBilling === "MANUAL" && (
                    <p className="text-[11px] leading-5 text-muted-foreground">
                      Cette boutique facture la livraison manuellement : le
                      livreur vous communique le montant lorsqu&apos;il prend la
                      commande.
                    </p>
                  )}
                  <div className="flex items-center justify-between border-t border-border/60 pt-2 text-base font-semibold">
                    <span>
                      {currentShop?.deliveryBilling === "AUTOMATIC" &&
                      estimatedFee !== null
                        ? "Total estimé"
                        : "Sous-total"}
                    </span>
                    <span className="font-mono">
                      {formatFcfa(
                        subtotal +
                          (currentShop?.deliveryBilling === "AUTOMATIC"
                            ? estimatedFee ?? 0
                            : 0),
                      )}
                    </span>
                  </div>
                  {currentShop?.deliveryBilling === "AUTOMATIC" &&
                    estimatedFee === null && (
                      <p className="text-[11px] text-muted-foreground">
                        Les frais de livraison seront calculés selon la distance
                        dès que vous aurez indiqué votre position.
                      </p>
                    )}
                </CardContent>
              </Card>
            </div>

            <Card className="border-border/70 shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Livraison</CardTitle>
                <CardDescription>
                  Où et comment souhaitez-vous recevoir votre commande ?
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  {error && (
                    <Alert variant="destructive">
                      <AlertDescription>{error}</AlertDescription>
                    </Alert>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="delivery-address">
                      Adresse de livraison
                    </Label>
                    <Textarea
                      id="delivery-address"
                      value={address}
                      onChange={(event) => setAddress(event.target.value)}
                      placeholder="Quartier, rue, repère pour le livreur…"
                      rows={2}
                      maxLength={200}
                      className="resize-none"
                      required
                      disabled={submitting}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="delivery-city">Ville (optionnel)</Label>
                      <Input
                        id="delivery-city"
                        value={city}
                        onChange={(event) => setCity(event.target.value)}
                        placeholder="Bamako"
                        maxLength={80}
                        disabled={submitting}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="delivery-phone">Téléphone</Label>
                      <Input
                        id="delivery-phone"
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                        placeholder="+223 70 00 00 00"
                        required
                        disabled={submitting}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="delivery-note">
                      Note pour le livreur (optionnel)
                    </Label>
                    <Input
                      id="delivery-note"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="Ex. Portail bleu, appeler en arrivant"
                      maxLength={300}
                      disabled={submitting}
                    />
                  </div>

                  <div className="space-y-2 rounded-xl border border-border/70 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">Ma position</p>
                        <p className="text-[11px] text-muted-foreground">
                          {position
                            ? `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}`
                            : "Nécessaire pour calculer la distance."}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={position ? "outline" : "default"}
                        onClick={() => void handleLocate()}
                        disabled={locating || submitting}
                      >
                        {locating ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <LocateFixed />
                        )}
                        Me localiser
                      </Button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitting || !position || cart.length === 0}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="animate-spin" />
                        Envoi de la commande…
                      </>
                    ) : (
                      <>
                        <ShoppingBag />
                        Commander
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    asChild
                  >
                    <Link href="/">
                      <ArrowLeft />
                      Continuer mes achats
                    </Link>
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
