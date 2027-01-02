import { connection } from "next/server";

import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import {
  businessChannel,
  CATALOG_CHANNEL,
  DELIVERY_CHANNEL,
  userChannel,
} from "@/lib/realtime";
import { getRedis, isRedisReady } from "@/lib/redis";

const HEARTBEAT_MS = 25_000;

/**
 * GET /api/realtime — flux SSE d'invalidation pour l'utilisateur connecté.
 *
 * Canaux abonnés :
 *  - son canal personnel (`rt:user:<id>`) ;
 *  - les canaux des commerces qu'il possède (`rt:business:<id>`) ;
 *  - le canal catalogue (`rt:catalog`) pour les produits et boutiques ;
 *  - le canal des livreurs (`rt:delivery`) s'il a un profil livreur actif.
 *
 * Le flux ne transporte que des signaux `{ type, at }` ; les données métier
 * restent chargées via les API authentifiées (aucune fuite inter-comptes).
 */
export async function GET(request: Request) {
  await connection();

  const auth = await getAuthContext();
  if (!auth) {
    return Response.json(
      { error: "Non authentifié." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const prisma = getPrisma();
  const [ownedBusinesses, deliveryProfile] = await Promise.all([
    prisma.business.findMany({
      where: { ownerId: auth.user.id },
      select: { id: true },
    }),
    prisma.deliveryProfile.findUnique({
      where: { userId: auth.user.id },
      select: { isActive: true },
    }),
  ]);

  const channels = [
    userChannel(auth.user.id),
    CATALOG_CHANNEL,
    ...ownedBusinesses.map((business) => businessChannel(business.id)),
  ];
  if (deliveryProfile?.isActive) {
    channels.push(DELIVERY_CHANNEL);
  }

  const encoder = new TextEncoder();
  const sseHeaders = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  };

  // Redis absent : réponse immédiate pour que le client arrête d'attendre et
  // bascule sur sa revalidation périodique (aucun blocage de requête).
  if (!isRedisReady()) {
    return new Response(
      `data: ${JSON.stringify({ type: "unavailable", at: Date.now() })}\n\n`,
      { headers: sseHeaders },
    );
  }

  const subscriber = getRedis().duplicate();
  subscriber.on("error", (error) => {
    console.error("[realtime] subscriber error:", error.message);
  });

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let handleSubscriberClose: (() => void) | null = null;

      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Flux déjà fermé côté client.
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", close);
        subscriber.removeAllListeners("message");
        if (handleSubscriberClose) {
          subscriber.removeListener("close", handleSubscriberClose);
        }
        subscriber.disconnect();
        try {
          controller.close();
        } catch {
          // Déjà fermé.
        }
      };

      // Ping applicatif visible par le client : il alimente la détection de
      // connexion morte (comme un heartbeat de messagerie).
      const heartbeat = setInterval(() => {
        send(
          `data: ${JSON.stringify({ type: "ping", at: Date.now() })}\n\n`,
        );
      }, HEARTBEAT_MS);
      cleanup = close;

      request.signal.addEventListener("abort", close);

      // Si la connexion Redis tombe, on prévient le client : il bascule sur
      // le repli périodique et se reconnecte plus tard (pas de flux muet).
      handleSubscriberClose = () => {
        if (closed) return;
        send(
          `data: ${JSON.stringify({ type: "unavailable", at: Date.now() })}\n\n`,
        );
        close();
      };
      subscriber.on("close", handleSubscriberClose);

      let subscribedToDelivery = channels.includes(DELIVERY_CHANNEL);

      subscriber.on("message", (channel, message) => {
        // Un compte qui active son espace livreur en cours de connexion reçoit
        // aussitôt le canal des commandes disponibles, sans se reconnecter.
        if (
          !subscribedToDelivery &&
          message === "profile" &&
          channel === userChannel(auth.user.id)
        ) {
          subscribedToDelivery = true;
          void subscriber.subscribe(DELIVERY_CHANNEL).catch((error: Error) => {
            console.error("[realtime] delivery subscribe failed:", error.message);
          });
        }
        send(
          `data: ${JSON.stringify({
            type: message || "update",
            at: Date.now(),
          })}\n\n`,
        );
      });

      try {
        await subscriber.subscribe(...channels);
        send(
          `data: ${JSON.stringify({ type: "connected", at: Date.now() })}\n\n`,
        );
      } catch (error) {
        console.error("[realtime] subscribe failed:", (error as Error).message);
        send(
          `data: ${JSON.stringify({ type: "unavailable", at: Date.now() })}\n\n`,
        );
        close();
      }
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, { headers: sseHeaders });
}
