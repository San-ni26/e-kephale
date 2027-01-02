"use client";

import {
  Bell,
  MessageSquare,
  Package,
  Heart,
  MessageCircle,
  UserPlus,
  Truck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCachedQuery } from "@/hooks/use-cached-query";
import {
  NOTIFICATIONS_URL,
  notificationsCacheKey,
  type NotificationItem,
  type NotificationsPayload,
} from "@/lib/notifications-shared";

interface NotificationListProps {
  onClose: () => void;
  onMarkAllRead: () => void;
}

const NOTIFICATION_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  NEW_MESSAGE: MessageSquare,
  NEW_ORDER: Package,
  ORDER_STATUS: Package,
  DELIVERY_ASSIGNED: Truck,
  DELIVERY_ARRIVED: Truck,
  NEW_FOLLOWER: UserPlus,
  REEL_LIKE: Heart,
  REEL_COMMENT: MessageCircle,
};

/**
 * Liste déroulante des notifications de l'utilisateur.
 * S'appuie sur le cache partagé avec la cloche : affichage instantané à
 * l'ouverture et mise à jour en temps réel sans requête supplémentaire.
 */
export function NotificationList({
  onClose,
  onMarkAllRead,
}: NotificationListProps) {
  const { user } = useAuth();
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const router = useRouter();
  const notificationsQuery = useCachedQuery<NotificationsPayload>(
    notificationsCacheKey(user?.id ?? "anonymous"),
    user ? NOTIFICATIONS_URL : null,
    {
      enabled: Boolean(user),
      staleMs: 15_000,
      realtimeTypes: ["notification"],
      pollMs: 30_000,
      fallbackError: "Impossible de charger les notifications.",
    },
  );
  const notifications = notificationsQuery.data?.notifications ?? [];
  const loading = notificationsQuery.loading;

  const handleNotificationClick = async (notification: NotificationItem) => {
    // Marquer comme lue (mise à jour immédiate du cache partagé).
    if (!notification.isRead) {
      try {
        const response = await fetch(`/api/notifications/${notification.id}/read`, {
          method: "POST",
        });
        if (response.ok) {
          notificationsQuery.mutate((current) => ({
            ...current,
            unreadCount: Math.max(0, current.unreadCount - 1),
            notifications: current.notifications.map((item) =>
              item.id === notification.id ? { ...item, isRead: true } : item,
            ),
          }));
        }
      } catch (error) {
        console.error("[notifications] mark read failed:", error);
      }
    }

    // Navigation selon le type.
    const data = notification.data;
    switch (notification.type) {
      case "NEW_MESSAGE":
        if (data?.conversationId) {
          router.push(`/messages?c=${encodeURIComponent(String(data.conversationId))}`);
        } else {
          router.push("/messages");
        }
        break;
      case "NEW_ORDER":
      case "ORDER_STATUS":
      case "DELIVERY_ASSIGNED":
      case "DELIVERY_ARRIVED":
        if (data?.orderId) {
          router.push(`/commandes?order=${data.orderId}`);
        } else {
          router.push("/commandes");
        }
        break;
      case "NEW_FOLLOWER":
        if (data?.followerId) {
          router.push(`/profil?user=${data.followerId}`);
        } else {
          router.push("/profil");
        }
        break;
      case "REEL_LIKE":
      case "REEL_COMMENT":
        if (data?.reelId) {
          router.push(`/?reel=${data.reelId}`);
        } else {
          router.push("/");
        }
        break;
      default:
        break;
    }

    onClose();
  };

  const handleMarkAllRead = async () => {
    try {
      setMarkingAllRead(true);
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      notificationsQuery.mutate((current) => ({
        ...current,
        unreadCount: 0,
        notifications: current.notifications.map((item) => ({
          ...item,
          isRead: true,
          readAt: new Date().toISOString(),
        })),
      }));
      onMarkAllRead();
    } catch (error) {
      console.error("[notifications] mark all read failed:", error);
      toast.error("Impossible de marquer les notifications comme lues.");
    } finally {
      setMarkingAllRead(false);
    }
  };

  const formatRelativeTime = (date: string) => {
    const now = Date.now();
    const then = new Date(date).getTime();
    const seconds = Math.floor((now - then) / 1000);

    if (seconds < 60) return "À l'instant";
    if (seconds < 3600) return `Il y a ${Math.floor(seconds / 60)} min`;
    if (seconds < 86400) return `Il y a ${Math.floor(seconds / 3600)} h`;
    if (seconds < 604800) return `Il y a ${Math.floor(seconds / 86400)} j`;
    return new Date(date).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
    });
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
        <h3 className="text-[17px] font-semibold">Notifications</h3>
        {unreadCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleMarkAllRead}
            disabled={markingAllRead}
            className="h-8 px-2 text-[13px]"
          >
            Tout marquer comme lu
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted-foreground">
          <Bell className="size-12 opacity-20" />
          <p className="text-[15px]">Aucune notification</p>
        </div>
      ) : (
        <ScrollArea className="max-h-[min(13.5rem,calc(100dvh-11rem))] w-full overscroll-contain">
          <div className="divide-y divide-border/60">
            {notifications.map((notification) => {
              const IconComponent = NOTIFICATION_ICONS[notification.type] ?? Bell;
              return (
                <button
                  key={notification.id}
                  onClick={() => void handleNotificationClick(notification)}
                  className={`flex w-full min-w-0 gap-3 px-4 py-3 text-left transition-colors hover:bg-accent ${
                    !notification.isRead ? "bg-primary/5" : ""
                  }`}
                >
                  <div className="flex-shrink-0 pt-0.5">
                    <div
                      className={`flex size-10 items-center justify-center rounded-full ${
                        !notification.isRead ? "bg-primary/10" : "bg-muted"
                      }`}
                    >
                      <IconComponent
                        className={`size-5 ${
                          !notification.isRead ? "text-primary" : "text-muted-foreground"
                        }`}
                      />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <p
                        className={`min-w-0 break-words text-[15px] leading-snug [overflow-wrap:anywhere] ${
                          !notification.isRead ? "font-semibold" : "font-medium"
                        }`}
                      >
                        {notification.title}
                      </p>
                      {!notification.isRead && (
                        <span className="mt-1 size-2 flex-shrink-0 rounded-full bg-primary" />
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 break-words text-sm leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                      {notification.message}
                    </p>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {formatRelativeTime(notification.createdAt)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
