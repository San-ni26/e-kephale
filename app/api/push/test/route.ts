import { getAuthContext } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import {
  isWebPushConfigured,
  sendPushNotification,
} from "@/lib/web-push";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/push/test — envoie une notification push de test à l'utilisateur
 * courant (sur tous ses appareils abonnés). Permet de vérifier la réception
 * lorsque l'application est en arrière-plan ou fermée.
 */
export async function POST() {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json(
      { error: "Non authentifié." },
      { status: 401, headers: NO_STORE },
    );
  }

  const limit = await rateLimit({
    key: `push-test:${auth.user.id}`,
    limit: 5,
    windowSeconds: 60,
  });
  if (!limit.success) {
    return Response.json(
      { error: "Trop de notifications de test. Réessayez dans une minute." },
      { status: 429, headers: NO_STORE },
    );
  }

  if (!isWebPushConfigured()) {
    return Response.json(
      { error: "Les notifications push ne sont pas configurées sur le serveur." },
      { status: 503, headers: NO_STORE },
    );
  }

  const result = await sendPushNotification(auth.user.id, {
    title: "e-Kephale",
    message:
      "Les notifications push fonctionnent, même lorsque l'application est fermée.",
    data: { url: "/parametres" },
  });

  if (result.sent === 0 && result.failed > 0) {
    return Response.json(
      {
        error: "Impossible de joindre l'appareil abonné.",
        ...result,
      },
      { status: 502, headers: NO_STORE },
    );
  }

  return Response.json(result, { headers: NO_STORE });
}
