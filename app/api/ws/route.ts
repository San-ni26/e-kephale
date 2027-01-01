/**
 * Endpoint WebSocket pour les mises à jour temps réel.
 * Utilise Server-Sent Events (SSE) car Next.js ne supporte pas WebSocket natif.
 * Pour WebSocket vrai, utiliser un serveur séparé ou Vercel avec Edge Functions.
 */

import { connection } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { getPostgresRealtime, REALTIME_CHANNELS } from "@/lib/postgres-realtime";
import { getPrisma } from "@/lib/prisma";

const HEARTBEAT_MS = 30_000;

/**
 * GET /api/ws — flux temps réel via SSE avec notifications PostgreSQL.
 * Plus performant que /api/realtime car reçoit les mises à jour directement de la DB.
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
  const pgRealtime = getPostgresRealtime();

  // Récupérer les contextes utilisateur (commerces, livreur)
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

  const encoder = new TextEncoder();
  const sseHeaders = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  };

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const send = (data: any) => {
        if (closed) return;
        try {
          const payload = JSON.stringify({
            ...data,
            timestamp: Date.now(),
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        } catch {
          // Flux déjà fermé
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", close);
        pgRealtime.off("notification", handleNotification);
        try {
          controller.close();
        } catch {
          // Déjà fermé
        }
      };

      cleanup = close;
      request.signal.addEventListener("abort", close);

      // Heartbeat pour maintenir la connexion
      const heartbeat = setInterval(() => {
        send({ type: "ping" });
      }, HEARTBEAT_MS);

      // Handler pour les notifications PostgreSQL
      const handleNotification = (event: any) => {
        const { channel, payload } = event;

        // Filtrer selon le contexte utilisateur
        const userId = payload.userId;
        
        // Notifications pour cet utilisateur : n'émettre que les créations,
        // pas les mises à jour de isRead (qui déclencheraient un faux toast).
        if (channel === REALTIME_CHANNELS.NOTIFICATIONS && userId === auth.user.id) {
          if (payload.operation === "INSERT") {
            send({ type: "notification", data: payload });
          }
          return;
        }

        // Messages pour les conversations de cet utilisateur
        if (channel === REALTIME_CHANNELS.MESSAGES) {
          // On envoie à tous les participants (filtrage côté client)
          send({ type: "message", data: payload });
          return;
        }

        // Commandes
        if (channel === REALTIME_CHANNELS.ORDERS) {
          const isOwner = ownedBusinesses.some(b => 
            payload.businessId === b.id
          );
          const isCustomer = payload.customerId === auth.user.id;
          const isDeliverer = payload.delivererId === auth.user.id;
          const canSeeOrder = deliveryProfile?.isActive && payload.operation === 'INSERT';

          if (isOwner || isCustomer || isDeliverer || canSeeOrder) {
            send({ type: "order", data: payload });
          }
          return;
        }

        // Reels (feed updates)
        if (channel === REALTIME_CHANNELS.REELS) {
          send({ type: "reel", data: payload });
          return;
        }

        // Utilisateurs (profil updates)
        if (channel === REALTIME_CHANNELS.USERS && userId === auth.user.id) {
          send({ type: "profile", data: payload });
          return;
        }
      };

      // S'abonner aux notifications PostgreSQL
      pgRealtime.on("notification", handleNotification);

      // Message de connexion
      send({ type: "connected", userId: auth.user.id });

      console.log(`[WS] Client connected: ${auth.user.id}`);
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, { headers: sseHeaders });
}
