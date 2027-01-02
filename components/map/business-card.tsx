"use client";

import Link from "next/link";
import { Phone, Star, Store } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { thumbnailUrl } from "@/lib/thumbnails";
import type { Business } from "@/lib/types";
import { cn } from "@/lib/utils";

export function formatCategory(category: string): string {
  return category
    .split(/[\s_-]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function directionsUrl(business: Business): string {
  const destination = `${business.latitude},${business.longitude}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

interface BusinessCardProps {
  business: Business;
  onChat: (business: Business) => void;
  chatLoading: boolean;
  compact?: boolean;
}

export function BusinessCard({
  business,
  onChat,
  chatLoading,
  compact = false,
}: BusinessCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/95 shadow-xl shadow-black/10 backdrop-blur",
        compact ? "p-4" : "p-4",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="rounded-full text-[10px] font-medium">
              {formatCategory(business.category)}
            </Badge>
            {business.rating !== null && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Star className="size-3 fill-current" />
                {business.rating.toFixed(1).replace(".", ",")}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 truncate text-base font-semibold tracking-tight">
            {business.name}
          </h3>
          {business.address && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {business.address}
              {business.city ? ` · ${business.city}` : ""}
            </p>
          )}
        </div>
        {business.profileImageUrl ? (
          <span className="flex size-10 shrink-0 overflow-hidden rounded-xl bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbnailUrl(business.profileImageUrl, 160) ?? business.profileImageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </span>
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
            <Store className="size-[18px]" />
          </span>
        )}
      </div>

      {business.description && !compact && (
        <p className="text-sm leading-6 text-foreground/85">
          {business.description}
        </p>
      )}
      {business.description && compact && (
        <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
          {business.description}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {business.canChat ? (
          <Button
            size="sm"
            className="flex-1"
            onClick={() => onChat(business)}
            disabled={chatLoading}
          >
            {chatLoading ? "Ouverture…" : "Discuter"}
          </Button>
        ) : (
          <span className="flex-1 rounded-lg border border-dashed border-border px-3 py-1.5 text-center text-[11px] text-muted-foreground">
            Votre commerce
          </span>
        )}

        <Button size="sm" variant="outline" asChild>
          <Link href={`/boutiques/${business.id}`}>Boutique</Link>
        </Button>

        <Button size="sm" variant="outline" asChild>
          <a
            href={directionsUrl(business)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Itinéraire
          </a>
        </Button>

        {business.phone && (
          <Button size="sm" variant="outline" asChild>
            <a href={`tel:${business.phone}`} aria-label={`Appeler ${business.name}`}>
              <Phone className="size-3.5" />
              <span className="sr-only sm:not-sr-only">Appeler</span>
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
