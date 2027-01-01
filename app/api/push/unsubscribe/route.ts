import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";

/**
 * POST /api/push/unsubscribe — supprime un abonnement push.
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

  const { endpoint } = body;

  if (!endpoint) {
    return Response.json(
      { error: "L'endpoint de l'abonnement est requis." },
      { status: 400 }
    );
  }

  const prisma = getPrisma();

  try {
    await prisma.pushSubscription.deleteMany({
      where: {
        userId: auth.user.id,
        endpoint,
      },
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error("[Push] Erreur suppression abonnement:", error);
    return Response.json(
      { error: "Impossible de supprimer l'abonnement." },
      { status: 500 }
    );
  }
}
