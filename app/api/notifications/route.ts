import { getAuthContext } from "@/lib/auth";
import { markAllNotificationsAsRead } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/notifications — liste des notifications de l'utilisateur connecté.
 */
export async function GET(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json(
      { error: "Non authentifié." },
      { status: 401, headers: NO_STORE },
    );
  }

  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, 100)
      : 20;
  const cursor = url.searchParams.get("cursor");

  let cursorDate: Date | null = null;
  if (cursor) {
    const date = new Date(cursor);
    if (Number.isNaN(date.getTime())) {
      return Response.json(
        { error: "Curseur de pagination invalide." },
        { status: 400, headers: NO_STORE },
      );
    }
    cursorDate = date;
  }

  const prisma = getPrisma();

  const where = {
    userId: auth.user.id,
    ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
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

  return Response.json(
    {
      notifications,
      unreadCount,
      nextCursor:
        notifications.length === limit
          ? notifications[notifications.length - 1]?.createdAt.toISOString()
          : null,
    },
    { headers: NO_STORE },
  );
}

/**
 * POST /api/notifications — marquer toutes les notifications comme lues.
 */
export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return Response.json(
      { error: "Non authentifié." },
      { status: 401, headers: NO_STORE },
    );
  }

  let body: { action?: unknown };
  try {
    body = (await request.json()) as { action?: unknown };
  } catch {
    return Response.json(
      { error: "Corps JSON invalide." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (body?.action === "mark_all_read") {
    await markAllNotificationsAsRead(auth.user.id);
    return Response.json({ success: true }, { headers: NO_STORE });
  }

  return Response.json(
    { error: "Action non reconnue." },
    { status: 400, headers: NO_STORE },
  );
}
