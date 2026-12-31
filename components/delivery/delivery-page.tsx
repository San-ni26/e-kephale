"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  PhoneCall,
  RefreshCw,
  Store,
  Truck,
} from "lucide-react";
import { toast } from "sonner";

import { DeliveryRegisterForm } from "@/components/delivery/delivery-register-form";
import { CallLink, OrderCard } from "@/components/orders/order-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRealtime } from "@/hooks/use-realtime";
import { requestCurrentPosition } from "@/lib/browser-geo";
import { formatMessageTime } from "@/lib/format";
import {
  formatFcfa,
  formatKm,
  haversineKm,
  type Coordinates,
} from "@/lib/geo";
import {
  isActiveOrderStatus,
  isTrackingOrderStatus,
} from "@/lib/order-status";
import type { DeliveryProfileView, OrderView } from "@/lib/types";
import { cn } from "@/lib/utils";

const DeliveryMap = dynamic(
  () =>
    import("@/components/delivery/delivery-map").then((mod) => mod.DeliveryMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-56 w-full items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-xs text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" />
        Chargement de l&apos;itinéraire…
      </div>
    ),
  },
);

const NearbyShopsMap = dynamic(
  () =>
    import("@/components/delivery/nearby-shops-map").then(
      (mod) => mod.NearbyShopsMap,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-56 w-full items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-xs text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" />
        Chargement de la carte des boutiques…
      </div>
    ),
  },
);

type LocationStatus = "pending" | "ready" | "denied" | "error" | "unavailable";

function shopInitials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

function orderSummary(order: OrderView): string {
  const shown = order.items
    .slice(0, 2)
    .map((item) => `${item.name} × ${item.quantity}`)
    .join(" · ");
  const rest = order.items.length - 2;
  return rest > 0 ? `${shown} · +${rest}` : shown;
}

function totalLabel(order: OrderView): string {
  return order.deliveryFee === null
    ? `${formatFcfa(order.total)} + livraison`
    : formatFcfa(order.total);
}

export function DeliveryPage() {
  const [checking, setChecking] = useState(true);
  const [isDeliverer, setIsDeliverer] = useState(false);
  const [profile, setProfile] = useState<DeliveryProfileView | null>(null);
  const [available, setAvailable] = useState<OrderView[]>([]);
  const [mine, setMine] = useState<OrderView[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [manualFees, setManualFees] = useState<Record<string, string>>({});
  const [courierPosition, setCourierPosition] = useState<Coordinates | null>(
    null,
  );
  const [locationStatus, setLocationStatus] =
    useState<LocationStatus>("pending");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const latestPositionRef = useRef<Coordinates | null>(null);

  useRealtime(() => setReloadKey((value) => value + 1));

  useEffect(() => {
    let cancelled = false;
    fetch("/api/delivery/profile", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { deliverer?: DeliveryProfileView | null; error?: string }
          | null;
        if (cancelled) return;
        if (!response.ok) {
          setError(data?.error ?? "Impossible de charger votre profil livreur.");
          return;
        }
        if (data?.deliverer) {
          setProfile(data.deliverer);
          setIsDeliverer(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Impossible de charger votre profil livreur.");
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isDeliverer) return;
    let cancelled = false;

    const load = () => {
      fetch("/api/delivery/orders", { cache: "no-store" })
        .then(async (response) => {
          const data = (await response.json().catch(() => null)) as
            | {
                deliverer?: DeliveryProfileView | null;
                available?: OrderView[];
                mine?: OrderView[];
                error?: string;
                code?: string;
              }
            | null;
          if (cancelled) return;
          if (!response.ok) {
            if (data?.code === "NOT_DELIVERER") {
              setIsDeliverer(false);
              return;
            }
            setError(data?.error ?? "Impossible de charger les commandes.");
            return;
          }
          setError(null);
          if (data?.deliverer) setProfile(data.deliverer);
          setAvailable(data?.available ?? []);
          setMine(data?.mine ?? []);
        })
        .catch(() => {
          if (!cancelled) {
            setError(
              "Impossible de charger les commandes. Vérifiez votre connexion.",
            );
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingOrders(false);
        });
    };

    void load();
    // Repli si le flux SSE est indisponible (les événements mettent à jour immédiatement).
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isDeliverer, reloadKey]);

  // Géolocalisation continue : tri des commandes par proximité de la boutique
  // et partage de la position avec les clients / boutiques pendant les courses.
  useEffect(() => {
    if (!isDeliverer) return;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      const timer = window.setTimeout(
        () => setLocationStatus("unavailable"),
        0,
      );
      return () => window.clearTimeout(timer);
    }
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const point: Coordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        latestPositionRef.current = point;
        setCourierPosition(point);
        setLocationStatus("ready");
      },
      (geoError) => {
        setLocationStatus(
          geoError.code === geoError.PERMISSION_DENIED ? "denied" : "error",
        );
      },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [isDeliverer]);

  const shareOrderIds = useMemo(
    () =>
      mine
        .filter((order) => isTrackingOrderStatus(order.status))
        .map((order) => order.id),
    [mine],
  );
  const shareKey = shareOrderIds.join(",");

  useEffect(() => {
    if (!shareKey) return;
    const ids = shareKey.split(",");
    const send = () => {
      const point = latestPositionRef.current;
      if (!point) return;
      for (const orderId of ids) {
        fetch(`/api/orders/${orderId}/location`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(point),
        }).catch(() => undefined);
      }
    };
    send();
    const interval = window.setInterval(send, 5000);
    return () => window.clearInterval(interval);
  }, [shareKey]);

  const shopGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        business: OrderView["business"];
        orders: OrderView[];
      }
    >();
    for (const order of available) {
      const existing = groups.get(order.business.id);
      if (existing) {
        existing.orders.push(order);
      } else {
        groups.set(order.business.id, {
          business: order.business,
          orders: [order],
        });
      }
    }
    const list = Array.from(groups.values()).map((group) => ({
      ...group,
      distanceKm: courierPosition
        ? haversineKm(courierPosition, {
            latitude: group.business.latitude,
            longitude: group.business.longitude,
          })
        : null,
      orders: [...group.orders].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    }));
    list.sort((a, b) => {
      if (a.distanceKm === null && b.distanceKm === null) {
        return a.business.name.localeCompare(b.business.name, "fr");
      }
      if (a.distanceKm === null) return 1;
      if (b.distanceKm === null) return -1;
      return a.distanceKm - b.distanceKm;
    });
    return list;
  }, [available, courierPosition]);

  const selectedOrder = useMemo(
    () => available.find((order) => order.id === selectedOrderId) ?? null,
    [available, selectedOrderId],
  );

  const replaceMine = useCallback((updated: OrderView) => {
    setMine((current) => {
      const exists = current.some((order) => order.id === updated.id);
      return exists
        ? current.map((order) => (order.id === updated.id ? updated : order))
        : [updated, ...current];
    });
  }, []);

  async function postStatus(
    order: OrderView,
    body: Record<string, unknown>,
    successMessage: string,
  ): Promise<OrderView | null> {
    const key = `${order.id}:${String(body.action)}`;
    setBusyKey(key);
    try {
      const response = await fetch(`/api/orders/${order.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as
        | { order?: OrderView; error?: string }
        | null;
      if (!response.ok || !data?.order) {
        toast.error(data?.error ?? "Action impossible pour le moment.");
        return null;
      }
      toast.success(successMessage);
      return data.order;
    } catch {
      toast.error("Action impossible. Vérifiez votre connexion.");
      return null;
    } finally {
      setBusyKey(null);
    }
  }

  async function acceptOrder(order: OrderView) {
    const body: Record<string, unknown> = { action: "accept" };
    if (order.deliveryBilling === "MANUAL") {
      const raw = manualFees[order.id] ?? "";
      if (raw.trim() === "") {
        toast.error("Indiquez le montant de la livraison (facturation manuelle).");
        return;
      }
      const fee = Number(raw);
      if (!Number.isFinite(fee) || fee < 0) {
        toast.error("Montant de livraison invalide.");
        return;
      }
      body.deliveryFee = Math.round(fee);
    }
    const updated = await postStatus(
      order,
      body,
      `Commande ${order.reference} prise en charge — dirigez-vous vers la boutique.`,
    );
    if (!updated) return;
    setAvailable((current) => current.filter((item) => item.id !== order.id));
    setSelectedOrderId(null);
    replaceMine(updated);
  }

  async function atBusinessOrder(order: OrderView) {
    const updated = await postStatus(
      order,
      { action: "at_business" },
      "Arrivée à la boutique signalée — la boutique doit confirmer la remise du colis.",
    );
    if (updated) replaceMine(updated);
  }

  async function arriveOrder(order: OrderView) {
    const updated = await postStatus(
      order,
      { action: "arrive" },
      "Arrivée signalée : le client est alerté.",
    );
    if (!updated) return;
    replaceMine(updated);
    const phone = updated.customer.phone ?? updated.deliveryPhone;
    if (phone) {
      toast.info("Lancement de l'appel au client…");
      window.location.href = `tel:${phone}`;
    }
  }

  async function deliverOrder(order: OrderView) {
    const updated = await postStatus(
      order,
      { action: "deliver" },
      "Livraison confirmée. Le client doit maintenant clôturer l'achat.",
    );
    if (updated) replaceMine(updated);
  }

  async function releaseOrder(order: OrderView) {
    if (
      !window.confirm(
        `Relâcher la commande ${order.reference} ? Elle redeviendra disponible pour un autre livreur.`,
      )
    ) {
      return;
    }
    const updated = await postStatus(
      order,
      { action: "release" },
      "Commande relâchée.",
    );
    if (updated) {
      setMine((current) => current.filter((item) => item.id !== order.id));
      setReloadKey((value) => value + 1);
    }
  }

  async function retryLocation() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setLocationStatus("unavailable");
      toast.error("La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    setLocationStatus("pending");
    try {
      const point = await requestCurrentPosition({
        enableHighAccuracy: true,
        maximumAge: 0,
      });
      latestPositionRef.current = point;
      setCourierPosition(point);
      setLocationStatus("ready");
      toast.success("Position mise à jour — commandes triées par proximité.");
    } catch (geoError) {
      setLocationStatus("denied");
      toast.error(
        geoError instanceof Error
          ? geoError.message
          : "Position indisponible pour le moment.",
      );
    }
  }

  if (checking) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement de votre espace livreur…
      </div>
    );
  }

  if (!isDeliverer || !profile) {
    return (
      <div className="h-full overflow-y-auto">
        <DeliveryRegisterForm
          onRegistered={(nextProfile) => {
            setProfile(nextProfile);
            setIsDeliverer(true);
            setError(null);
          }}
        />
      </div>
    );
  }

  const activeMine = mine.filter((order) => isActiveOrderStatus(order.status));
  const historyMine = mine.filter(
    (order) => !isActiveOrderStatus(order.status),
  );

  const locationHint =
    locationStatus === "ready"
      ? "Position active — commandes triées de la boutique la plus proche à la plus éloignée."
      : locationStatus === "denied"
        ? "Localisation refusée : autorisez l'accès pour trier les commandes par proximité."
        : locationStatus === "unavailable"
          ? "Géolocalisation indisponible sur cet appareil."
          : locationStatus === "error"
            ? "Position indisponible pour le moment. Réessayez pour activer le tri par proximité."
            : "Recherche de votre position en cours…";

  const nearbyShops = shopGroups.map((group) => ({
    id: group.business.id,
    name: group.business.name,
    latitude: group.business.latitude,
    longitude: group.business.longitude,
    distanceKm: group.distanceKm,
    orderCount: group.orders.length,
  }));

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Activité
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Truck className="size-6" />
              Espace livreur
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Prenez les commandes, rejoignez la boutique, faites valider la
              remise du colis puis livrez le client en suivant l&apos;itinéraire
              routier.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadingOrders(true);
                setReloadKey((value) => value + 1);
              }}
              disabled={loadingOrders}
            >
              {loadingOrders ? (
                <Loader2 className="animate-spin" />
              ) : (
                <RefreshCw />
              )}
              Actualiser
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/commandes">Mes achats</Link>
            </Button>
          </div>
        </div>

        <Card className="border-border/70 shadow-none">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <CheckCircle2 className="size-4" />
                Profil livreur actif
              </p>
              <p className="mt-1 text-muted-foreground">
                {profile.vehicle ? `Véhicule : ${profile.vehicle} · ` : ""}
                {profile.isIndependent
                  ? "Livreur indépendant — toutes les commandes en attente sont visibles."
                  : `${profile.businesses.length} boutique(s) associée(s).`}
              </p>
              {profile.businesses.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {profile.businesses.map((link) => (
                    <Link
                      key={link.delivererId}
                      href={`/boutiques/${link.businessId}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] transition-colors hover:bg-muted"
                    >
                      {link.businessName}
                      <span className="font-mono font-semibold tracking-[0.12em]">
                        {link.matricule}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              {available.length} disponible(s) · {activeMine.length} en cours
            </span>
          </CardContent>
        </Card>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <LocateFixed className="size-5" />
              Commandes disponibles
            </h2>
            <span className="font-mono text-[11px] text-muted-foreground">
              {String(available.length).padStart(2, "0")}
            </span>
          </div>

          {available.length === 0 ? (
            <Card className="border-dashed border-border/70 shadow-none">
              <CardContent className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
                <Truck className="size-5" />
                Aucune commande en attente pour le moment.
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <LocateFixed className="size-3.5" />
                  {locationHint}
                </span>
                {locationStatus !== "ready" && locationStatus !== "unavailable" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void retryLocation()}
                    disabled={locationStatus === "pending"}
                  >
                    {locationStatus === "pending" ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <LocateFixed />
                    )}
                    Réessayer
                  </Button>
                )}
              </div>

              <NearbyShopsMap
                shops={nearbyShops}
                userPosition={courierPosition}
                onSelectShop={(businessId) => {
                  const group = shopGroups.find(
                    (item) => item.business.id === businessId,
                  );
                  const firstOrder = group?.orders[0];
                  if (firstOrder) setSelectedOrderId(firstOrder.id);
                }}
              />

              <p className="text-[10px] text-muted-foreground">
                Touchez une boutique sur la carte ou une commande ci-dessous
                pour ouvrir sa fiche détaillée.
              </p>

              <div className="space-y-2.5">
                {shopGroups.map((group) => (
                  <div
                    key={group.business.id}
                    className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-3 px-3.5 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                          {shopInitials(group.business.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold tracking-tight">
                            {group.business.name}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {group.business.address ?? "Boutique"}
                            {group.business.city ? ` · ${group.business.city}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge
                          variant="outline"
                          className={cn(
                            "rounded-full text-[10px] font-medium",
                            group.distanceKm !== null &&
                              group.distanceKm <= 2 &&
                              "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                          )}
                        >
                          {group.distanceKm !== null
                            ? `À ${formatKm(group.distanceKm)}`
                            : "Distance inconnue"}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground">
                          {group.orders.length} commande
                          {group.orders.length > 1 ? "s" : ""}
                        </span>
                      </div>
                    </div>

                    <div className="divide-y divide-border/60 border-t border-border/60">
                      {group.orders.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => setSelectedOrderId(order.id)}
                          className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                                {order.reference}
                              </span>
                              <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                <Clock className="size-2.5" />
                                {formatMessageTime(order.createdAt)}
                              </span>
                              {order.deliveryBilling === "MANUAL" && (
                                <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-300">
                                  Frais à saisir
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs">
                              {orderSummary(order)}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                              <MapPin className="size-2.5 shrink-0" />
                              {order.deliveryAddress}
                              {order.deliveryCity
                                ? `, ${order.deliveryCity}`
                                : ""}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono text-xs font-semibold">
                              {totalLabel(order)}
                            </p>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">
                              Boutique ↔ client{" "}
                              {formatKm(order.distanceKm)}
                            </p>
                          </div>
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Navigation className="size-5" />
              Mes livraisons
            </h2>
            <span className="font-mono text-[11px] text-muted-foreground">
              {String(activeMine.length).padStart(2, "0")} en cours
            </span>
          </div>

          {activeMine.length === 0 ? (
            <Card className="border-dashed border-border/70 shadow-none">
              <CardContent className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
                <Navigation className="size-5" />
                Aucune livraison en cours. Prenez une commande disponible.
              </CardContent>
            </Card>
          ) : (
            activeMine.map((order) => {
              const busy = busyKey?.startsWith(`${order.id}:`) ?? false;
              const showMap = isTrackingOrderStatus(order.status);
              const headingToShop =
                order.status === "ACCEPTED" || order.status === "AT_BUSINESS";
              return (
                <OrderCard
                  key={order.id}
                  order={order}
                  role="deliverer"
                  highlighted={
                    order.status === "AT_BUSINESS" ||
                    order.status === "IN_TRANSIT" ||
                    order.status === "ARRIVED"
                  }
                  actions={
                    <>
                      {order.status === "ACCEPTED" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => void atBusinessOrder(order)}
                            disabled={busy}
                          >
                            {busyKey === `${order.id}:at_business` ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Store />
                            )}
                            Je suis arrivé à la boutique
                          </Button>
                          {order.viewer.canRelease && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void releaseOrder(order)}
                              disabled={busy}
                            >
                              Relâcher
                            </Button>
                          )}
                        </>
                      )}

                      {order.status === "AT_BUSINESS" && (
                        <>
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Clock className="size-3.5" />
                            En attente de la remise du colis par la boutique.
                            Le trajet vers le client démarrera après sa
                            validation.
                          </span>
                          {order.viewer.canRelease && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void releaseOrder(order)}
                              disabled={busy}
                            >
                              Relâcher
                            </Button>
                          )}
                        </>
                      )}

                      {order.status === "IN_TRANSIT" && (
                        <Button
                          size="sm"
                          onClick={() => void arriveOrder(order)}
                          disabled={busy}
                        >
                          {busyKey === `${order.id}:arrive` ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <PhoneCall />
                          )}
                          Arrivé chez le client
                        </Button>
                      )}

                      {order.status === "ARRIVED" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => void deliverOrder(order)}
                            disabled={busy}
                          >
                            {busyKey === `${order.id}:deliver` ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <CheckCircle2 />
                            )}
                            Confirmer la livraison
                          </Button>
                          <span className="text-[11px] text-muted-foreground">
                            Client alerté — appelez-le si besoin.
                          </span>
                        </>
                      )}

                      {order.status === "DELIVERED" && (
                        <span className="text-xs text-muted-foreground">
                          Livraison confirmée — en attente que le client clôture
                          l&apos;achat.
                        </span>
                      )}

                      {order.customer.phone && (
                        <CallLink
                          phone={order.customer.phone}
                          label="Appeler le client"
                        />
                      )}
                    </>
                  }
                >
                  {showMap && (
                    <div className="mt-3 space-y-2">
                      <DeliveryMap
                        business={{
                          name: order.business.name,
                          latitude: order.business.latitude,
                          longitude: order.business.longitude,
                        }}
                        destination={{
                          latitude: order.deliveryLatitude,
                          longitude: order.deliveryLongitude,
                        }}
                        courier={courierPosition}
                        status={order.status}
                        className="h-52"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>
                          {headingToShop
                            ? "Point bleu : vous · B : boutique · itinéraire routier vers la boutique"
                            : "Point bleu : vous · B : boutique · C : client · itinéraire routier vers le client"}
                          {" · "}
                          {formatKm(order.distanceKm)}
                        </span>
                        <span>
                          {locationStatus === "ready"
                            ? "Position partagée en direct"
                            : locationStatus === "pending"
                              ? "Localisation en cours…"
                              : "Position non partagée"}
                        </span>
                      </div>
                    </div>
                  )}
                </OrderCard>
              );
            })
          )}
        </section>

        {historyMine.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-semibold tracking-tight">
              Historique
            </h2>
            {historyMine.map((order) => (
              <div key={order.id} className="space-y-1">
                <OrderCard order={order} role="deliverer" />
              </div>
            ))}
          </section>
        )}

        <div className="flex justify-center pb-4">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/parametres">Retour aux paramètres</Link>
          </Button>
        </div>
      </div>

      <Dialog
        open={Boolean(selectedOrder)}
        onOpenChange={(open) => {
          if (!open) setSelectedOrderId(null);
        }}
      >
        {selectedOrder && (
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="font-mono text-base">
                Commande {selectedOrder.reference}
              </DialogTitle>
              <DialogDescription>
                Fiche détaillée · {selectedOrder.business.name}
              </DialogDescription>
            </DialogHeader>

            <DeliveryMap
              business={{
                name: selectedOrder.business.name,
                latitude: selectedOrder.business.latitude,
                longitude: selectedOrder.business.longitude,
              }}
              destination={{
                latitude: selectedOrder.deliveryLatitude,
                longitude: selectedOrder.deliveryLongitude,
              }}
              courier={courierPosition}
              mode="to-customer"
              className="h-48"
            />

            <OrderCard
              order={selectedOrder}
              role="deliverer"
              highlighted
              actions={
                <>
                  {selectedOrder.deliveryBilling === "MANUAL" && (
                    <div className="flex items-end gap-2">
                      <div className="space-y-1">
                        <Label
                          htmlFor={`detail-fee-${selectedOrder.id}`}
                          className="text-[11px]"
                        >
                          Montant livraison (FCFA)
                        </Label>
                        <Input
                          id={`detail-fee-${selectedOrder.id}`}
                          type="number"
                          min={0}
                          step={25}
                          value={manualFees[selectedOrder.id] ?? ""}
                          onChange={(event) =>
                            setManualFees((current) => ({
                              ...current,
                              [selectedOrder.id]: event.target.value,
                            }))
                          }
                          placeholder="Ex. 1500"
                          className="h-8 w-32"
                          disabled={busyKey?.startsWith(
                            `${selectedOrder.id}:`,
                          )}
                        />
                      </div>
                    </div>
                  )}
                  <Button
                    size="sm"
                    onClick={() => void acceptOrder(selectedOrder)}
                    disabled={busyKey?.startsWith(`${selectedOrder.id}:`)}
                  >
                    {busyKey === `${selectedOrder.id}:accept` ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Truck />
                    )}
                    Prendre la commande
                  </Button>
                  <span className="text-[11px] text-muted-foreground">
                    Distance boutique ↔ client :{" "}
                    {formatKm(selectedOrder.distanceKm)}
                  </span>
                </>
              }
            />

            <p className="text-[11px] leading-5 text-muted-foreground">
              Après acceptation, vous recevrez l&apos;itinéraire routier
              jusqu&apos;à la boutique. La boutique validera la remise du colis
              avant que le trajet vers le client ne démarre.
            </p>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
