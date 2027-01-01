import { getAuthContext } from "@/lib/auth";
import { markAllNotificationsAsRead } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";

/**
 * GET /api/notifications — liste des notifications de l'utilisateur connecté.
 */
export async function GET(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json({ error: "Non authentifié." }, { status: 401 });
  }

  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  const limit = limitParam ? Math.min(parseInt(limitParam, 10), 100) : 20;
  const cursor = url.searchParams.get("cursor");

  const prisma = getPrisma();

  const where = {
    userId: auth.user.id,
    ...(cursor ? { createdAt: { lt: new Date(cursor) } } : {}),
  };

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.notification.count({
      where: { userId: auth.user.id, isRead: false },
    }),
  ]);

  return Response.json({
    notifications,
    unreadCount,
    nextCursor:
      notifications.length === limit
        ? notifications[notifications.length - 1]?.createdAt.toISOString()
        : null,
  });
}

/**
 * POST /api/notifications — marquer toutes les notifications comme lues.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json({ error: "Non authentifié." }, { status: 401 });
  }

  const body = await request.json();
  
  if (body.action === "mark_all_read") {
    await markAllNotificationsAsRead(auth.user.id);
    return Response.json({ success: true });
  }

  return Response.json({ error: "Action non reconnue." }, { status: 400 });
}
