"use client";

import { Bell } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useRealtimeNotifications } from "@/hooks/use-realtime-db";

import { NotificationList } from "./notification-list";

/**
 * Composant de cloche de notification avec badge de compteur.
 * S'intègre avec le système temps réel pour les mises à jour instantanées.
 */
export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);

  const loadUnreadCount = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?limit=1", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setUnreadCount(data.unreadCount ?? 0);
    } catch (error) {
      console.error("[notifications] failed to load count:", error);
    }
  }, []);

  useEffect(() => {
    void loadUnreadCount();
  }, [loadUnreadCount]);

  const handleRealtimeNotification = useCallback(() => {
    void loadUnreadCount();
    // Toast pour les nouvelles notifications
    toast.info("Vous avez une nouvelle notification", {
      duration: 3000,
    });
  }, [loadUnreadCount]);

  // Écouter les notifications temps réel depuis PostgreSQL
  useRealtimeNotifications(handleRealtimeNotification);

  const handleMarkAllRead = () => {
    setUnreadCount(0);
  };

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
      <PopoverContent align="end" className="w-96 p-0">
        <NotificationList
          onClose={() => setOpen(false)}
          onMarkAllRead={handleMarkAllRead}
          onNotificationRead={() => void loadUnreadCount()}
        />
      </PopoverContent>
    </Popover>
  );
}
