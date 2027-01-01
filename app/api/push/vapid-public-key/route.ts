import { getVapidPublicKey } from "@/lib/web-push";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/push/vapid-public-key — clé publique VAPID pour l'inscription push.
 */
export async function GET() {
  const publicKey = getVapidPublicKey();

  if (!publicKey) {
    return Response.json(
      { error: "Les notifications push ne sont pas configurées." },
      { status: 503, headers: NO_STORE },
    );
  }

  return Response.json({ publicKey }, { headers: NO_STORE });
}
