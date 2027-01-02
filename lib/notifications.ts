/**
 * Service de notifications push pour e-Kephale.
 *
 * Gère la création, l'envoi et la distribution des notifications aux utilisateurs.
 * S'intègre avec le système de temps réel (SSE) pour les notifications instantanées.
 */

import { after } from "next/server";

import {
  NotificationType,
  type Prisma,
} from "./generated/prisma/client";
import { getPrisma } from "./prisma";
import { publishRealtime, userChannel } from "./realtime";
import { sendPushNotification } from "./web-push";

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: Record<string, unknown>;
}

/**
 * Crée une notification et publie un signal temps réel.
 */
export async function createNotification(input: CreateNotificationInput) {
  const prisma = getPrisma();

  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      data: input.data as Prisma.InputJsonValue | undefined,
    },
  });

  // Publie un signal pour que l'interface se revalide.
  await publishRealtime([userChannel(input.userId)], "notification");

  // Envoyer la notification push native après la réponse HTTP pour ne pas
  // ralentir la requête tout en garantissant l'envoi côté serveur.
  const push = () =>
    sendPushNotification(input.userId, {
      title: input.title,
      message: input.message,
      type: input.type,
      data: input.data,
    })
      .then((result) => {
        if (result.failed > 0) {
          console.warn(
            `[Notifications] Push partiellement échouée pour ${input.userId}: ${result.sent} envoyée(s), ${result.failed} échec(s)`
          );
        }
      })
      .catch((error: Error) => {
        console.error("[Notifications] Push notification failed:", error.message);
      });

  try {
    after(push);
  } catch {
    // Contexte hors requête (script, test) : envoi direct en arrière-plan.
    void push();
  }

  return notification;
}

/**
 * Crée une notification pour un nouveau message.
 */
export async function notifyNewMessage(params: {
  recipientId: string;
  senderName: string;
  conversationId: string;
  preview: string;
}) {
  return createNotification({
    userId: params.recipientId,
    type: "NEW_MESSAGE",
    // Titre minimal : uniquement le nom de l'expéditeur (pas de préfixe
    // « Nouveau message de » ni de nom d'application).
    title: params.senderName,
    message: params.preview,
    data: {
      conversationId: params.conversationId,
    },
  });
}

/**
 * Crée une notification pour une nouvelle commande (commerçant).
 */
export async function notifyNewOrder(params: {
  businessOwnerId: string;
  orderReference: string;
  orderId: string;
  customerName: string;
  total: number;
}) {
  return createNotification({
    userId: params.businessOwnerId,
    type: "NEW_ORDER",
    title: "Nouvelle commande",
    message: `${params.customerName} a passé une commande (${params.orderReference}) de ${params.total} FCFA`,
    data: {
      orderId: params.orderId,
      orderReference: params.orderReference,
    },
  });
}

/**
 * Crée une notification pour un changement de statut de commande.
 */
export async function notifyOrderStatus(params: {
  customerId: string;
  orderReference: string;
  orderId: string;
  status: string;
  statusLabel: string;
}) {
  const messages: Record<string, string> = {
    ACCEPTED: "Votre commande a été acceptée",
    AT_BUSINESS: "Le livreur est arrivé chez le commerçant",
    IN_TRANSIT: "Votre commande est en route",
    ARRIVED: "Le livreur est arrivé",
    DELIVERED: "Votre commande a été livrée",
    COMPLETED: "Votre commande est terminée",
    CANCELLED: "Votre commande a été annulée",
  };

  return createNotification({
    userId: params.customerId,
    type: "ORDER_STATUS",
    title: "Mise à jour de commande",
    message: messages[params.status] || `Statut : ${params.statusLabel}`,
    data: {
      orderId: params.orderId,
      orderReference: params.orderReference,
      status: params.status,
    },
  });
}

/**
 * Crée une notification pour l'assignation d'une livraison (livreur).
 */
export async function notifyDeliveryAssigned(params: {
  delivererId: string;
  orderReference: string;
  orderId: string;
  businessName: string;
}) {
  return createNotification({
    userId: params.delivererId,
    type: "DELIVERY_ASSIGNED",
    title: "Nouvelle livraison",
    message: `Une livraison vous a été assignée depuis ${params.businessName} (${params.orderReference})`,
    data: {
      orderId: params.orderId,
      orderReference: params.orderReference,
    },
  });
}

/**
 * Crée une notification pour l'arrivée du livreur (client).
 */
export async function notifyDeliveryArrived(params: {
  customerId: string;
  orderReference: string;
  orderId: string;
  delivererName: string;
}) {
  return createNotification({
    userId: params.customerId,
    type: "DELIVERY_ARRIVED",
    title: "Livraison arrivée",
    message: `${params.delivererName} est arrivé avec votre commande (${params.orderReference})`,
    data: {
      orderId: params.orderId,
      orderReference: params.orderReference,
    },
  });
}

/**
 * Crée une notification pour un nouvel abonné.
 */
export async function notifyNewFollower(params: {
  followedId: string;
  followerName: string;
  followerId: string;
}) {
  return createNotification({
    userId: params.followedId,
    type: "NEW_FOLLOWER",
    title: "Nouvel abonné",
    message: `${params.followerName} s'est abonné à votre profil`,
    data: {
      followerId: params.followerId,
    },
  });
}

/**
 * Crée une notification pour un like sur un reel.
 */
export async function notifyReelLike(params: {
  reelOwnerId: string;
  likerName: string;
  likerId: string;
  reelId: string;
}) {
  return createNotification({
    userId: params.reelOwnerId,
    type: "REEL_LIKE",
    title: "Nouveau like",
    message: `${params.likerName} a aimé votre reel`,
    data: {
      likerId: params.likerId,
      reelId: params.reelId,
    },
  });
}

/**
 * Crée une notification pour un commentaire sur un reel.
 */
export async function notifyReelComment(params: {
  reelOwnerId: string;
  commenterName: string;
  commenterId: string;
  reelId: string;
  commentPreview: string;
}) {
  return createNotification({
    userId: params.reelOwnerId,
    type: "REEL_COMMENT",
    title: "Nouveau commentaire",
    message: `${params.commenterName} : ${params.commentPreview}`,
    data: {
      commenterId: params.commenterId,
      reelId: params.reelId,
    },
  });
}

/**
 * Marque une notification comme lue.
 */
export async function markNotificationAsRead(notificationId: string, userId: string) {
  const prisma = getPrisma();

  return prisma.notification.updateMany({
    where: {
      id: notificationId,
      userId,
      isRead: false,
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });
}

/**
 * Marque toutes les notifications d'un utilisateur comme lues.
 */
export async function markAllNotificationsAsRead(userId: string) {
  const prisma = getPrisma();

  return prisma.notification.updateMany({
    where: {
      userId,
      isRead: false,
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });
}

/**
 * Récupère le nombre de notifications non lues.
 */
export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const prisma = getPrisma();

  return prisma.notification.count({
    where: {
      userId,
      isRead: false,
    },
  });
}
