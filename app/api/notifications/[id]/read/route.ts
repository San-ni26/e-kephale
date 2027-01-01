import { getAuthContext } from "@/lib/auth";
import { markNotificationAsRead } from "@/lib/notifications";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/notifications/[id]/read — marquer une notification comme lue.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json(
      { error: "Non authentifié." },
      { status: 401, headers: NO_STORE },
    );
  }

  const { id } = await params;

  await markNotificationAsRead(id, auth.user.id);

  return Response.json({ success: true }, { headers: NO_STORE });
}
