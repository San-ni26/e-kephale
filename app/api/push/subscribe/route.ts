import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";

const NO_STORE = { "Cache-Control": "no-store" };

interface SubscribeBody {
  endpoint?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  };
}

/**
 * POST /api/push/subscribe — enregistre un abonnement push pour l'utilisateur.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json(
      { error: "Non authentifié." },
      { status: 401, headers: NO_STORE },
    );
  }

  let body: SubscribeBody;
  try {
    body = (await request.json()) as SubscribeBody;
  } catch {
    return Response.json(
      { error: "Corps JSON invalide." },
      { status: 400, headers: NO_STORE },
    );
  }

  const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
  const p256dh = typeof body?.keys?.p256dh === "string" ? body.keys.p256dh : "";
  const authKey = typeof body?.keys?.auth === "string" ? body.keys.auth : "";

  if (!endpoint || !p256dh || !authKey) {
    return Response.json(
      {
        error:
          "L'abonnement doit contenir endpoint, keys.p256dh et keys.auth.",
      },
      { status: 400, headers: NO_STORE },
    );
  }

  let endpointUrl: URL;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    return Response.json(
      { error: "Endpoint d'abonnement invalide." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (
    endpointUrl.protocol !== "https:" ||
    endpoint.length > 4096 ||
    p256dh.length > 512 ||
    authKey.length > 256
  ) {
    return Response.json(
      { error: "Données d'abonnement invalides." },
      { status: 400, headers: NO_STORE },
    );
  }

  const prisma = getPrisma();
  const userAgent = request.headers.get("user-agent") || undefined;

  try {
    // Upsert : créer ou mettre à jour l'abonnement. Le rattachement au compte
    // courant permet aussi de réattribuer un appareil partagé au nouvel
    // utilisateur connecté.
    const subscription = await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: {
        userId: auth.user.id,
        endpoint,
        p256dh,
        auth: authKey,
        userAgent,
      },
      update: {
        userId: auth.user.id,
        p256dh,
        auth: authKey,
        userAgent,
        updatedAt: new Date(),
      },
    });

    return Response.json(
      { success: true, id: subscription.id },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error(
      "[Push Subscribe] Erreur enregistrement abonnement:",
      error instanceof Error ? error.message : String(error),
    );
    return Response.json(
      { error: "Impossible d'enregistrer l'abonnement." },
      { status: 500, headers: NO_STORE },
    );
  }
}
