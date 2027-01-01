"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BellRing,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShoppingBag,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { CallLink, OrderCard } from "@/components/orders/order-card";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { useRealtime } from "@/hooks/use-realtime";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ACTIVE_ORDER_STATUSES,
  isTrackingOrderStatus,
} from "@/lib/order-status";
import type { OrderView } from "@/lib/types";

const DeliveryMap = dynamic(
  () =>
    import("@/components/delivery/delivery-map").then((mod) => mod.DeliveryMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-48 w-full items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-xs text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" />
        Chargement de la carte…
      </div>
    ),
  },
);

interface OrdersPayload {
  orders: OrderView[];
}

export function OrdersPage() {
  const { user } = useAuth();
  const ordersQuery = useCachedQuery<OrdersPayload>(
    `orders:${user?.id ?? "anonymous"}`,
    "/api/orders",
    {
      staleMs: 10_000,
      fallbackError:
        "Impossible de charger vos commandes. Vérifiez votre connexion.",
    },
  );
  const orders = useMemo(
    () => ordersQuery.data?.orders ?? [],
    [ordersQuery.data],
  );
  const loading = ordersQuery.loading;
  const error = ordersQuery.error;
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const announcedRef = useRef<Set<string>>(new Set());
  const { revalidate } = ordersQuery;

  useRealtime(() => {
    void revalidate();
  });

  useEffect(() => {
    for (const order of orders) {
      if (order.status === "ARRIVED" && !announcedRef.current.has(order.id)) {
        announcedRef.current.add(order.id);
        toast.info(
          `Votre livreur est arrivé pour la commande ${order.reference} !`,
          { duration: 8000 },
        );
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate?.([200, 100, 200]);
        }
      }
    }
  }, [orders]);

  // Repli silencieux si le flux SSE est indisponible.
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void revalidate();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [revalidate]);

  // Lien profond depuis une notification push : ?order=<id>.
  const deepLinkHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (loading || orders.length === 0) return;
    const requested = new URLSearchParams(window.location.search).get("order");
    if (!requested || deepLinkHandledRef.current === requested) return;
    const target = document.getElementById(`order-${requested}`);
    if (!target) return;
    deepLinkHandledRef.current = requested;
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [loading, orders]);

  async function handleAction(
    orderId: string,
    body: Record<string, unknown>,
    successMessage: string,
  ) {
    const key = `${orderId}:${String(body.action)}`;
    setBusyKey(key);
    try {
      const response = await fetch(`/api/orders/${orderId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as
        | { order?: OrderView; error?: string }
        | null;
      if (!response.ok || !data?.order) {
        toast.error(data?.error ?? "Action impossible pour le moment.");
        return;
      }
      const updated = data.order;
      ordersQuery.mutate((current) => ({
        ...current,
        orders: current.orders.map((order) =>
          order.id === updated.id ? updated : order,
        ),
      }));
      toast.success(successMessage);
    } catch {
      toast.error("Action impossible. Vérifiez votre connexion.");
    } finally {
      setBusyKey(null);
    }
  }

  function handleCancel(order: OrderView) {
    if (!window.confirm(`Annuler la commande ${order.reference} ?`)) return;
    void handleAction(
      order.id,
      { action: "cancel", reason: "Annulée par le client" },
      "Commande annulée.",
    );
  }

  function handleComplete(order: OrderView) {
    void handleAction(
      order.id,
      { action: "complete" },
      "Réception confirmée — commande clôturée. Merci !",
    );
  }

  const arrivedOrders = orders.filter((order) => order.status === "ARRIVED");
  const activeCount = orders.filter((order) =>
    ACTIVE_ORDER_STATUSES.includes(order.status),
  ).length;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Achats
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              Mes commandes
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Suivez vos livraisons en direct, confirmez la réception et clôturez
              vos achats.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/panier">
              <ShoppingBag />
              Mon panier
            </Link>
          </Button>
        </div>

        {arrivedOrders.length > 0 && (
          <Card className="border-violet-500/40 bg-violet-500/5 shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <BellRing className="size-4 animate-bounce" />
                Votre livreur est arrivé !
              </CardTitle>
              <CardDescription>
                Ouvrez la porte ou contactez le livreur. Une fois la remise
                effectuée, il confirmera la livraison et vous pourrez clôturer
                l&apos;achat.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {arrivedOrders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/30 bg-background/70 p-3 text-xs"
                >
                  <span>
                    <span className="font-mono font-semibold">
                      {order.reference}
                    </span>
                    {order.deliverer ? ` · ${order.deliverer.name}` : ""} ·{" "}
                    {order.business.name}
                  </span>
                  <CallLink
                    phone={order.deliverer?.phone}
                    label="Appeler le livreur"
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Chargement de vos commandes…
          </div>
        ) : error && orders.length === 0 ? (
          <Card className="border-border/70 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm">{error}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void ordersQuery.refresh()}
              >
                <RefreshCw />
                Réessayer
              </Button>
            </CardContent>
          </Card>
        ) : orders.length === 0 ? (
          <Card className="border-dashed border-border/70 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                <ShoppingBag className="size-5" />
              </span>
              <div>
                <p className="text-sm font-medium">Aucune commande</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Commandez depuis un produit ou un reel pour voir vos commandes
                  ici.
                </p>
              </div>
              <Button asChild>
                <Link href="/">Découvrir le fil</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {activeCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {activeCount} commande(s) en cours · actualisation automatique
                toutes les 4 s
              </p>
            )}
            {orders.map((order) => {
              const busy = busyKey?.startsWith(`${order.id}:`) ?? false;
              return (
                <div key={order.id} id={`order-${order.id}`} className="scroll-mt-4">
                  <OrderCard
                    order={order}
                    role="customer"
                    highlighted={order.status === "DELIVERED"}
                    actions={
                      <>
                        {order.status === "DELIVERED" && (
                          <Button
                            size="sm"
                            onClick={() => handleComplete(order)}
                            disabled={busy}
                          >
                            {busy ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <CheckCircle2 />
                            )}
                            J&apos;ai reçu — clôturer l&apos;achat
                          </Button>
                        )}
                        {order.viewer.canCancel && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleCancel(order)}
                            disabled={busy}
                          >
                            Annuler la commande
                          </Button>
                        )}
                        {order.deliverer?.phone && (
                          <CallLink
                            phone={order.deliverer.phone}
                            label="Appeler le livreur"
                          />
                        )}
                      </>
                    }
                  >
                    {isTrackingOrderStatus(order.status) && (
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
                          courier={
                            order.delivererLatitude !== null &&
                            order.delivererLongitude !== null
                              ? {
                                  latitude: order.delivererLatitude,
                                  longitude: order.delivererLongitude,
                                }
                              : null
                          }
                          status={order.status}
                          className="h-48"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>
                            {order.status === "ACCEPTED" ||
                            order.status === "AT_BUSINESS"
                              ? "Le livreur se dirige vers la boutique"
                              : order.status === "IN_TRANSIT"
                                ? "Le colis est en route vers vous"
                                : "Le livreur est sur place"}
                          </span>
                          <span>
                            Suivi en direct · actualisation 4 s
                          </span>
                        </div>
                      </div>
                    )}
                  </OrderCard>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
