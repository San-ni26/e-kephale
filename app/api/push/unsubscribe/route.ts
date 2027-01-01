import { getAuthContext } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/push/unsubscribe — supprime un abonnement push.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json(
      { error: "Non authentifié." },
      { status: 401, headers: NO_STORE },
    );
  }

  let body: { endpoint?: unknown };
  try {
    body = (await request.json()) as { endpoint?: unknown };
  } catch {
    return Response.json(
      { error: "Corps JSON invalide." },
      { status: 400, headers: NO_STORE },
    );
  }

  const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";

  if (!endpoint) {
    return Response.json(
      { error: "L'endpoint de l'abonnement est requis." },
      { status: 400, headers: NO_STORE },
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

    return Response.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    console.error(
      "[Push] Erreur suppression abonnement:",
      error instanceof Error ? error.message : String(error),
    );
    return Response.json(
      { error: "Impossible de supprimer l'abonnement." },
      { status: 500, headers: NO_STORE },
    );
  }
}
