/**
 * Service de notifications push Web via Web Push API.
 */

import "server-only";
import * as webPush from "web-push";
import { getServerEnv } from "./env";
import { getPrisma } from "./prisma";

let isConfigured = false;
let configurationAttempted = false;

/**
 * Configure les clés VAPID pour web-push.
 * Peut être appelée plusieurs fois sans effet de bord.
 */
export function configureWebPush() {
  if (isConfigured || configurationAttempted) return;
  configurationAttempted = true;

  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = getServerEnv();
  const publicKey = VAPID_PUBLIC_KEY?.trim();
  const privateKey = VAPID_PRIVATE_KEY?.trim();
  const subject = VAPID_SUBJECT?.trim();

  if (!publicKey || !privateKey || !subject) {
    console.warn(
      "[WebPush] Clés VAPID non configurées. Les notifications push sont désactivées."
    );
    return;
  }

  try {
    webPush.setVapidDetails(subject, publicKey, privateKey);
    isConfigured = true;
    console.log("[WebPush] Configuré avec succès");
  } catch (error) {
    console.error(
      "[WebPush] Clés VAPID invalides, notifications push désactivées:",
      error instanceof Error ? error.message : error
    );
  }
}

/**
 * Vérifie si Web Push est configuré (et tente la configuration si besoin).
 */
export function isWebPushConfigured(): boolean {
  if (!isConfigured) configureWebPush();
  return isConfigured;
}

/**
 * Obtient la clé publique VAPID pour l'inscription côté client.
 */
export function getVapidPublicKey(): string | null {
  const { VAPID_PUBLIC_KEY } = getServerEnv();
  const publicKey = VAPID_PUBLIC_KEY?.trim();
  return publicKey || null;
}

/**
 * Options d'expédition Web Push :
 * - urgence haute pour réveiller l'appareil même en arrière-plan / veille ;
 * - TTL de 48 h pour ne pas perdre une alerte si le téléphone est hors ligne ;
 * - timeout réseau borné pour ne pas bloquer l'envoi aux autres appareils.
 */
const PUSH_OPTIONS = {
  TTL: 48 * 60 * 60,
  urgency: "high" as const,
  timeout: 10_000,
};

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
  // Configuration paresseuse : garantit que les clés VAPID sont chargées même
  // si ce module est instancié dans un autre bundle que app/layout.tsx.
  if (!isConfigured) configureWebPush();
  if (!isConfigured) {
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
            // Le type est aussi inclus dans data pour que le clic du service
            // worker puisse router même si un ancien worker est encore actif.
            data: {
              ...(payload.data ?? {}),
              ...(payload.type ? { type: payload.type } : {}),
            },
            image: payload.image,
            icon: payload.icon || "/icons/icon-192x192.png",
            badge: payload.badge || "/icons/icon-192x192.png",
            actions: payload.actions,
            requireInteraction: payload.requireInteraction,
            timestamp: Date.now(),
          }),
          PUSH_OPTIONS,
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
