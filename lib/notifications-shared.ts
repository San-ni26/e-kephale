/**
 * Types et clés partagés entre la cloche et la liste des notifications.
 * Les deux composants utilisent la même clé de cache : un seul appel réseau
 * alimente le badge et la liste, et toute lecture met à jour les deux.
 */

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationsPayload {
  notifications: NotificationItem[];
  unreadCount: number;
  nextCursor: string | null;
}

export const NOTIFICATIONS_LIMIT = 20;
export const NOTIFICATIONS_URL = `/api/notifications?limit=${NOTIFICATIONS_LIMIT}`;

export function notificationsCacheKey(userId: string): string {
  return `notifications:${userId}`;
}
