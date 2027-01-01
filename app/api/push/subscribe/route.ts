import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";

/**
 * POST /api/push/subscribe — enregistre un abonnement push pour l'utilisateur.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json({ error: "Non authentifié." }, { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const { endpoint, keys } = body;

  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return Response.json(
      {
        error:
          "L'abonnement doit contenir endpoint, keys.p256dh et keys.auth.",
      },
      { status: 400 }
    );
  }

  const prisma = getPrisma();
  const userAgent = request.headers.get("user-agent") || undefined;

  try {
    // Upsert : créer ou mettre à jour l'abonnement
    const subscription = await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: {
        userId: auth.user.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        userAgent,
      },
      update: {
        p256dh: keys.p256dh,
        auth: keys.auth,
        userAgent,
        updatedAt: new Date(),
      },
    });

    return Response.json({ success: true, id: subscription.id });
  } catch (error) {
    console.error("[Push] Erreur enregistrement abonnement:", error);
    return Response.json(
      { error: "Impossible d'enregistrer l'abonnement." },
      { status: 500 }
    );
  }
}
