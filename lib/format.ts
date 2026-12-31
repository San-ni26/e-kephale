/** Formatting helpers shared by client components (no server-only imports). */

export function getInitials(name?: string | null): string {
  const value = (name ?? "").trim();
  if (!value) return "?";
  const parts = value.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Relative French time label: « à l'instant », « il y a 5 min », « il y a 2 h »… */
export function timeAgo(value: string | Date): string {
  const date = toDate(value);
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

  if (seconds < 45) return "à l'instant";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `il y a ${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `il y a ${days} j`;
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Time label inside chat bubbles. */
export function formatMessageTime(value: string | Date): string {
  const date = toDate(value);
  const now = new Date();
  const time = new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  if (isSameDay(date, now)) return time;
  const day = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(date);
  return `${day} · ${time}`;
}

/** Short date for conversation lists. */
export function formatShortDate(value: string | Date): string {
  const date = toDate(value);
  const now = new Date();
  if (isSameDay(date, now)) {
    return new Intl.DateTimeFormat("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatLongDate(value: string | Date): string {
  const date = toDate(value);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatCount(value: number): string {
  if (value < 1000) return String(value);
  const compact = (value / 1000).toFixed(1).replace(/\.0$/, "");
  return `${compact.replace(".", ",")} k`;
}
