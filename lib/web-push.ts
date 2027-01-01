/**
 * Service de notifications push Web via Web Push API.
 */

import "server-only";
import * as webPush from "web-push";
import { getServerEnv } from "./env";
import { getPrisma } from "./prisma";

let isConfigured = false;

/**
 * Configure les clés VAPID pour web-push.
 * À appeler une seule fois au démarrage.
 */
export function configureWebPush() {
  if (isConfigured) return;

  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = getServerEnv();

  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    console.warn(
      "[WebPush] Clés VAPID non configurées. Les notifications push sont désactivées."
    );
    return;
  }

  webPush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  isConfigured = true;
  console.log("[WebPush] Configuré avec succès");
}

/**
 * Vérifie si Web Push est configuré.
 */
export function isWebPushConfigured(): boolean {
  return isConfigured;
}

/**
 * Obtient la clé publique VAPID pour l'inscription côté client.
 */
export function getVapidPublicKey(): string | null {
  const { VAPID_PUBLIC_KEY } = getServerEnv();
  return VAPID_PUBLIC_KEY || null;
}

export interface PushNotificationPayload {
  title: string;
  message: string;
  type?: string;
  data?: Record<string, unknown>;
  image?: string;
  icon?: string;
  badge?: string;
  actions?: Array<{
    action: string;
    title: string;
    icon?: string;
  }>;
  requireInteraction?: boolean;
}

/**
 * Envoie une notification push à un utilisateur spécifique.
 */
export async function sendPushNotification(
  userId: string,
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number }> {
  if (!isConfigured) {
    console.warn("[WebPush] Non configuré, notification ignorée");
    return { sent: 0, failed: 0 };
  }

  const prisma = getPrisma();

  // Récupérer tous les abonnements de l'utilisateur
  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId },
  });

  if (subscriptions.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const results = await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        const pushSubscription = {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        };

        await webPush.sendNotification(
          pushSubscription,
          JSON.stringify({
            title: payload.title,
            message: payload.message,
            type: payload.type,
            data: payload.data,
            image: payload.image,
            icon: payload.icon || "/icons/icon-192x192.png",
            badge: payload.badge || "/icons/icon-192x192.png",
            actions: payload.actions,
            requireInteraction: payload.requireInteraction,
          })
        );

        return { success: true };
      } catch (error) {
        console.error(
          `[WebPush] Échec d'envoi à ${sub.endpoint.substring(0, 50)}...`,
          error
        );

        // Si l'abonnement n'est plus valide (410 Gone ou 404 Not Found), le supprimer
        if (
          error &&
          typeof error === "object" &&
          "statusCode" in error &&
          (error.statusCode === 410 || error.statusCode === 404)
        ) {
          await prisma.pushSubscription
            .delete({ where: { id: sub.id } })
            .catch(() => {
              // Ignorer les erreurs de suppression
            });
        }

        return { success: false };
      }
    })
  );

  const sent = results.filter(
    (r) => r.status === "fulfilled" && r.value.success
  ).length;
  const failed = results.length - sent;

  return { sent, failed };
}

/**
 * Envoie une notification push à plusieurs utilisateurs.
 */
export async function sendPushNotificationToUsers(
  userIds: string[],
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number }> {
  const results = await Promise.allSettled(
    userIds.map((userId) => sendPushNotification(userId, payload))
  );

  const totals = results.reduce(
    (acc, result) => {
      if (result.status === "fulfilled") {
        acc.sent += result.value.sent;
        acc.failed += result.value.failed;
      } else {
        acc.failed += 1;
      }
      return acc;
    },
    { sent: 0, failed: 0 }
  );

  return totals;
}
