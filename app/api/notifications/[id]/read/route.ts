import { getAuthContext } from "@/lib/auth";
import { markNotificationAsRead } from "@/lib/notifications";

/**
 * POST /api/notifications/[id]/read — marquer une notification comme lue.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json({ error: "Non authentifié." }, { status: 401 });
  }

  const { id } = await params;
  
  await markNotificationAsRead(id, auth.user.id);
  
  return Response.json({ success: true });
}
