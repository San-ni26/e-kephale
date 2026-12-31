import type { OrderStatus } from "@/lib/types";

/** Libellés et descriptions français du cycle de vie d'une commande. */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "En attente d'un livreur",
  ACCEPTED: "Livreur assigné",
  AT_BUSINESS: "À la boutique",
  IN_TRANSIT: "En cours de livraison",
  ARRIVED: "Livreur arrivé",
  DELIVERED: "Livraison à confirmer",
  COMPLETED: "Commande terminée",
  CANCELLED: "Commande annulée",
};

export const ORDER_STATUS_DESCRIPTIONS: Record<OrderStatus, string> = {
  PENDING: "La commande est transmise aux livreurs disponibles.",
  ACCEPTED: "Un livreur a pris la commande en charge et se rend à la boutique.",
  AT_BUSINESS:
    "Le livreur est arrivé à la boutique. La boutique doit confirmer la remise du colis.",
  IN_TRANSIT: "Le colis a été remis au livreur, qui se rend chez le client.",
  ARRIVED: "Le livreur est sur place et le client est alerté.",
  DELIVERED: "Le livreur a remis la commande ; le client doit confirmer.",
  COMPLETED: "Le client a confirmé la réception : l'achat est clôturé.",
  CANCELLED: "La commande a été annulée.",
};

export type OrderBadgeTone =
  | "pending"
  | "active"
  | "shop"
  | "arrived"
  | "success"
  | "muted"
  | "danger";

export const ORDER_STATUS_TONES: Record<OrderStatus, OrderBadgeTone> = {
  PENDING: "pending",
  ACCEPTED: "active",
  AT_BUSINESS: "shop",
  IN_TRANSIT: "active",
  ARRIVED: "arrived",
  DELIVERED: "pending",
  COMPLETED: "success",
  CANCELLED: "danger",
};

export const ORDER_STATUS_BADGE_CLASSES: Record<OrderBadgeTone, string> = {
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  active: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  shop: "border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
  arrived: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  success: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  muted: "border-border bg-muted text-muted-foreground",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
};

export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  "PENDING",
  "ACCEPTED",
  "AT_BUSINESS",
  "IN_TRANSIT",
  "ARRIVED",
  "DELIVERED",
];

/** Statuts pendant lesquels le livreur partage sa position et le client le voit en direct. */
export const TRACKING_ORDER_STATUSES: OrderStatus[] = [
  "ACCEPTED",
  "AT_BUSINESS",
  "IN_TRANSIT",
  "ARRIVED",
];

export function isActiveOrderStatus(status: OrderStatus): boolean {
  return ACTIVE_ORDER_STATUSES.includes(status);
}

export function isTrackingOrderStatus(status: OrderStatus): boolean {
  return TRACKING_ORDER_STATUSES.includes(status);
}

export type DeliveryMapMode = "to-business" | "to-customer" | "overview";

/** Étape d'itinéraire affichée : vers la boutique, puis vers le client. */
export function deliveryMapMode(status: OrderStatus): DeliveryMapMode {
  if (status === "ACCEPTED" || status === "AT_BUSINESS") return "to-business";
  if (
    status === "IN_TRANSIT" ||
    status === "ARRIVED" ||
    status === "DELIVERED" ||
    status === "COMPLETED"
  ) {
    return "to-customer";
  }
  return "overview";
}

export const ORDER_BILLING_LABELS: Record<"AUTOMATIC" | "MANUAL", string> = {
  AUTOMATIC: "Facturation automatique",
  MANUAL: "Facturation manuelle",
};
