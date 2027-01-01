import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";

/**
 * POST /api/push/subscribe — enregistre un abonnement push pour l'utilisateur.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    console.error("[Push Subscribe] Non authentifié");
    return Response.json({ error: "Non authentifié." }, { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch (err) {
    console.error("[Push Subscribe] Corps JSON invalide:", err);
    return Response.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const { endpoint, keys } = body;

  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    console.error("[Push Subscribe] Données manquantes:", { endpoint, keys });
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
        userId: auth.user.id, // Au cas où l'endpoint existe mais avec un autre utilisateur
        p256dh: keys.p256dh,
        auth: keys.auth,
        userAgent,
        updatedAt: new Date(),
      },
    });

    console.log("[Push Subscribe] Succès:", subscription.id, "userId:", auth.user.id);
    return Response.json({ success: true, id: subscription.id });
  } catch (error) {
    console.error("[Push Subscribe] Erreur enregistrement abonnement:", error);
    
    // Si c'est une erreur de contrainte unique, c'est probablement déjà inscrit
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      console.log("[Push Subscribe] Abonnement existe déjà, on considère ça comme un succès");
      return Response.json({ success: true, alreadyExists: true });
    }
    
    return Response.json(
      { error: "Impossible d'enregistrer l'abonnement.", details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
