import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import type { OrderView } from "@/lib/types";

export const orderInclude = {
  customer: { select: { id: true, name: true, phone: true } },
  business: true,
  deliverer: { select: { id: true, name: true, phone: true } },
  items: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.DeliveryOrderInclude;

export type OrderWithRelations = Prisma.DeliveryOrderGetPayload<{
  include: typeof orderInclude;
}>;

export interface DelivererContext {
  userId: string;
  isDeliverer: boolean;
  /**
   * `null` : l'utilisateur n'est pas livreur.
   * `[]` : livreur sans boutique associée (indépendant) → voit toutes les commandes.
   * `[...]` : livreur rattaché à ces boutiques uniquement.
   */
  businessIds: string[] | null;
}

/** Charge le profil livreur et les boutiques auxquelles il est rattaché. */
export async function getDelivererContext(
  userId: string,
): Promise<DelivererContext> {
  const prisma = getPrisma();
  const profile = await prisma.deliveryProfile.findUnique({
    where: { userId },
    select: { isActive: true },
  });

  if (!profile?.isActive) {
    return { userId, isDeliverer: false, businessIds: null };
  }

  const links = await prisma.deliverer.findMany({
    where: { userId },
    select: { businessId: true },
  });

  return {
    userId,
    isDeliverer: true,
    businessIds: Array.from(new Set(links.map((link) => link.businessId))),
  };
}

/** Un livreur peut-il voir et prendre une commande en attente de cette boutique ? */
export function canDelivererViewBusiness(
  ctx: DelivererContext,
  businessId: string,
): boolean {
  if (!ctx.isDeliverer || !ctx.businessIds) return false;
  if (ctx.businessIds.length === 0) return true;
  return ctx.businessIds.includes(businessId);
}

/** Transforme une commande Prisma en vue API, avec droits et téléphones masqués. */
export function toOrderView(
  order: OrderWithRelations,
  ctx: DelivererContext,
): OrderView {
  const isCustomer = order.customerId === ctx.userId;
  const isOwner = order.business.ownerId === ctx.userId;
  const isDeliverer = order.delivererId === ctx.userId;
  const eligibleForOrder = canDelivererViewBusiness(ctx, order.businessId);

  const canAccept =
    order.status === "PENDING" &&
    !isCustomer &&
    ctx.isDeliverer &&
    eligibleForOrder;

  const canViewPhone = isCustomer || isOwner || isDeliverer;

  return {
    id: order.id,
    reference: order.reference,
    status: order.status,
    deliveryBilling: order.deliveryBilling,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    deliveryAddress: order.deliveryAddress,
    deliveryCity: order.deliveryCity,
    deliveryPhone: canViewPhone ? order.deliveryPhone : null,
    deliveryNote: order.deliveryNote,
    deliveryLatitude: order.deliveryLatitude,
    deliveryLongitude: order.deliveryLongitude,
    distanceKm: order.distanceKm,
    delivererLatitude: order.delivererLatitude,
    delivererLongitude: order.delivererLongitude,
    delivererLocationAt: order.delivererLocationAt
      ? order.delivererLocationAt.toISOString()
      : null,
    createdAt: order.createdAt.toISOString(),
    acceptedAt: order.acceptedAt ? order.acceptedAt.toISOString() : null,
    atBusinessAt: order.atBusinessAt ? order.atBusinessAt.toISOString() : null,
    inTransitAt: order.inTransitAt ? order.inTransitAt.toISOString() : null,
    arrivedAt: order.arrivedAt ? order.arrivedAt.toISOString() : null,
    deliveredAt: order.deliveredAt ? order.deliveredAt.toISOString() : null,
    completedAt: order.completedAt ? order.completedAt.toISOString() : null,
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    cancelReason: order.cancelReason,
    business: {
      id: order.business.id,
      name: order.business.name,
      category: order.business.category,
      address: order.business.address,
      city: order.business.city,
      phone: order.business.phone,
      latitude: order.business.latitude,
      longitude: order.business.longitude,
      ownerId: order.business.ownerId,
    },
    customer: {
      id: order.customer.id,
      name: order.customer.name ?? "Client",
      phone: canViewPhone ? order.customer.phone : null,
    },
    deliverer: order.deliverer
      ? {
          id: order.deliverer.id,
          name: order.deliverer.name ?? "Livreur",
          phone: canViewPhone ? order.deliverer.phone : null,
        }
      : null,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.name,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    })),
    viewer: {
      isCustomer,
      isOwner,
      isDeliverer,
      canAccept,
      canCancel:
        (isCustomer || isOwner) &&
        (order.status === "PENDING" || order.status === "ACCEPTED"),
      canRelease:
        isDeliverer &&
        (order.status === "ACCEPTED" || order.status === "AT_BUSINESS"),
    },
  };
}

/** Sérialise la fiche d'un livreur rattaché à un commerce. */
export function toDelivererEntry(deliverer: {
  id: string;
  businessId: string;
  userId: string | null;
  name: string;
  phone: string;
  matricule: string;
  createdAt: Date;
}) {
  return {
    id: deliverer.id,
    businessId: deliverer.businessId,
    userId: deliverer.userId,
    name: deliverer.name,
    phone: deliverer.phone,
    matricule: deliverer.matricule,
    linked: Boolean(deliverer.userId),
    createdAt: deliverer.createdAt.toISOString(),
  };
}

/** Profil livreur complet (boutiques rattachées et matricules). */
export async function getDeliveryProfileView(userId: string) {
  const prisma = getPrisma();
  const profile = await prisma.deliveryProfile.findUnique({
    where: { userId },
    include: {
      user: { select: { id: true, name: true } },
    },
  });
  if (!profile) return null;

  const links = await prisma.deliverer.findMany({
    where: { userId },
    include: {
      business: {
        select: {
          id: true,
          name: true,
          category: true,
          address: true,
          city: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const businesses = links.map((link) => ({
    delivererId: link.id,
    businessId: link.business.id,
    businessName: link.business.name,
    businessCategory: link.business.category,
    businessAddress: link.business.address,
    businessCity: link.business.city,
    matricule: link.matricule,
  }));

  return {
    id: profile.id,
    userId: profile.userId,
    vehicle: profile.vehicle,
    createdAt: profile.createdAt.toISOString(),
    businesses,
    isIndependent: profile.isActive && businesses.length === 0,
  };
}
