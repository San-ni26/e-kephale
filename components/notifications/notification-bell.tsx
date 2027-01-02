"use client";

import { Bell } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { useRealtime } from "@/hooks/use-realtime";
import {
  NOTIFICATIONS_URL,
  notificationsCacheKey,
  type NotificationsPayload,
} from "@/lib/notifications-shared";

import { NotificationList } from "./notification-list";

/**
 * Cloche de notification avec badge de compteur.
 * Le compteur et la liste partagent le même cache et le même flux temps réel.
 */
export function NotificationBell() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  const notificationsQuery = useCachedQuery<NotificationsPayload>(
    notificationsCacheKey(user?.id ?? "anonymous"),
    user ? NOTIFICATIONS_URL : null,
    {
      enabled: Boolean(user),
      staleMs: 15_000,
      realtimeTypes: ["notification"],
      pollMs: 30_000,
    },
  );
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  // Toast uniquement pour les vraies notifications (pas pour un resync).
  useRealtime((event) => {
    if (event.type !== "notification") return;
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "hidden"
    ) {
      return;
    }
    toast.info("Vous avez une nouvelle notification", {
      duration: 3000,
    });
  }, ["notification"]);

  const handleMarkAllRead = useCallback(() => {
    notificationsQuery.mutate((current) => ({
      ...current,
      unreadCount: 0,
      notifications: current.notifications.map((item) => ({
        ...item,
        isRead: true,
      })),
    }));
  }, [notificationsQuery]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="size-5" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="w-[min(24rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border-border/60 p-0 shadow-xl outline-none"
      >
        <NotificationList
          onClose={() => setOpen(false)}
          onMarkAllRead={handleMarkAllRead}
        />
      </PopoverContent>
    </Popover>
  );
}
