"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  Clock,
  MapPin,
  Package,
  Phone,
  Store,
  UserRound,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatFcfa, formatKm } from "@/lib/geo";
import { formatMessageTime } from "@/lib/format";
import {
  ORDER_BILLING_LABELS,
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_DESCRIPTIONS,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
} from "@/lib/order-status";
import type { OrderStatus, OrderView } from "@/lib/types";
import { cn } from "@/lib/utils";

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-full text-[10px] font-medium",
        ORDER_STATUS_BADGE_CLASSES[ORDER_STATUS_TONES[status]],
      )}
    >
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}

export type OrderCardRole = "customer" | "commerce" | "deliverer";

interface OrderCardProps {
  order: OrderView;
  role: OrderCardRole;
  actions?: ReactNode;
  children?: ReactNode;
  highlighted?: boolean;
}

/** Carte de commande partagée par les espaces client, commerce et livreur. */
export function OrderCard({
  order,
  role,
  actions,
  children,
  highlighted = false,
}: OrderCardProps) {
  const title =
    role === "customer" ? order.business.name : order.customer.name;

  return (
    <article
      className={cn(
        "rounded-2xl border bg-card p-4 shadow-sm",
        highlighted
          ? "border-foreground/30 ring-2 ring-foreground/10"
          : "border-border/70",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {order.reference}
            </span>
            <OrderStatusBadge status={order.status} />
          </div>
          <h3 className="mt-1.5 flex items-center gap-1.5 truncate text-base font-semibold tracking-tight">
            {role === "customer" ? (
              <Store className="size-4 shrink-0 text-muted-foreground" />
            ) : (
              <UserRound className="size-4 shrink-0 text-muted-foreground" />
            )}
            <Link
              href={
                role === "customer"
                  ? `/boutiques/${order.business.id}`
                  : role === "commerce"
                    ? `/commandes`
                    : `/boutiques/${order.business.id}`
              }
              className="truncate hover:underline"
            >
              {title}
            </Link>
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {role === "customer"
              ? `${order.business.address ?? "Boutique"}${order.business.city ? ` · ${order.business.city}` : ""}`
              : role === "commerce"
                ? `Client · ${order.deliveryPhone ?? order.customer.phone ?? "téléphone masqué"}`
                : `Boutique · ${order.business.name}${order.deliveryCity ? ` · ${order.deliveryCity}` : ""}`}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 text-right">
          <span className="text-sm font-semibold">
            {order.deliveryFee === null
              ? `${formatFcfa(order.total)} + livraison`
              : formatFcfa(order.total)}
          </span>
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock className="size-3" />
            {formatMessageTime(order.createdAt)}
          </span>
        </div>
      </div>

      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {ORDER_STATUS_DESCRIPTIONS[order.status]}
      </p>

      <div className="mt-3 space-y-1.5 rounded-xl border border-border/60 bg-muted/30 p-3 text-xs">
        {order.items.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <Package className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">
                {item.name}{" "}
                <span className="text-muted-foreground">× {item.quantity}</span>
              </span>
            </span>
            <span className="shrink-0 font-mono">
              {formatFcfa(item.unitPrice * item.quantity)}
            </span>
          </div>
        ))}
        <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Sous-total</span>
            <span className="font-mono text-foreground">
              {formatFcfa(order.subtotal)}
            </span>
          </div>
          <div className="flex items-center justify-between text-muted-foreground">
            <span>
              Livraison{" "}
              <span className="text-[10px]">
                ({ORDER_BILLING_LABELS[order.deliveryBilling].toLowerCase()})
              </span>
            </span>
            <span className="font-mono text-foreground">
              {order.deliveryFee === null
                ? "À définir"
                : formatFcfa(order.deliveryFee)}
            </span>
          </div>
          <div className="flex items-center justify-between font-medium">
            <span>Total</span>
            <span className="font-mono">
              {order.deliveryFee === null
                ? `${formatFcfa(order.total)} + livraison`
                : formatFcfa(order.total)}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <div className="flex items-start gap-2 rounded-xl border border-border/60 p-2.5">
          <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="font-medium">Livraison</p>
            <p className="mt-0.5 break-words text-muted-foreground">
              {order.deliveryAddress}
              {order.deliveryCity ? `, ${order.deliveryCity}` : ""}
            </p>
            <p className="mt-1 font-mono text-[10px] text-muted-foreground">
              Boutique ↔ client : {formatKm(order.distanceKm)}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-border/60 p-2.5">
          {role === "customer" ? (
            <Store className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <UserRound className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0">
            <p className="font-medium">
              {role === "customer" ? "Livreur" : "Contact client"}
            </p>
            {role === "customer" ? (
              order.deliverer ? (
                <>
                  <p className="mt-0.5 text-muted-foreground">
                    {order.deliverer.name}
                  </p>
                  {order.deliverer.phone && (
                    <a
                      href={`tel:${order.deliverer.phone}`}
                      className="mt-1 inline-flex items-center gap-1 font-medium hover:underline"
                    >
                      <Phone className="size-3" />
                      {order.deliverer.phone}
                    </a>
                  )}
                </>
              ) : (
                <p className="mt-0.5 text-muted-foreground">
                  {order.status === "PENDING"
                    ? "En attente qu'un livreur prenne la commande."
                    : "Aucun livreur assigné."}
                </p>
              )
            ) : (
              <>
                <p className="mt-0.5 text-muted-foreground">
                  {order.customer.name}
                </p>
                {order.deliveryPhone && (
                  <a
                    href={`tel:${order.deliveryPhone}`}
                    className="mt-1 inline-flex items-center gap-1 font-medium hover:underline"
                  >
                    <Phone className="size-3" />
                    {order.deliveryPhone}
                  </a>
                )}
                {role === "commerce" && order.deliverer && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Livreur : {order.deliverer.name}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {order.deliveryNote && (
        <p className="mt-2 rounded-xl border border-dashed border-border/70 p-2.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Note :</span>{" "}
          {order.deliveryNote}
        </p>
      )}

      {children}

      {actions && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          {actions}
        </div>
      )}
    </article>
  );
}

export function CallLink({
  phone,
  label,
}: {
  phone: string | null | undefined;
  label: string;
}) {
  if (!phone) return null;
  return (
    <a
      href={`tel:${phone}`}
      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Phone className="size-3.5" />
      {label}
    </a>
  );
}
