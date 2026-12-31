"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import {
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  Store,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  BusinessCard,
  formatCategory,
} from "@/components/map/business-card";
import type { MapFocus } from "@/components/map/business-map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Business } from "@/lib/types";
import { cn } from "@/lib/utils";

const BusinessMap = dynamic(
  () => import("@/components/map/business-map").then((mod) => mod.BusinessMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted/50 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
        <p className="text-xs">Chargement de la carte…</p>
      </div>
    ),
  },
);

const ALL = "Toutes";

export function MapPage() {
  const router = useRouter();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>(ALL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const [userPosition, setUserPosition] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [chatLoadingId, setChatLoadingId] = useState<string | null>(null);
  const chatRequestRef = useRef(false);

  const fetchBusinesses = useCallback(async () => {
    try {
      const response = await fetch("/api/businesses", { cache: "no-store" });
      const data = (await response.json().catch(() => null)) as
        | { businesses?: Business[]; error?: string }
        | null;
      if (!response.ok) {
        if (response.status !== 401) {
          setError(data?.error ?? "Impossible de charger les commerces.");
        }
        return;
      }
      setBusinesses(data?.businesses ?? []);
    } catch {
      setError("Impossible de charger les commerces. Vérifiez votre connexion.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBusinesses = useCallback(async () => {
    setLoading(true);
    setError(null);
    await fetchBusinesses();
  }, [fetchBusinesses]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/businesses", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { businesses?: Business[]; error?: string }
          | null;
        if (cancelled) return;
        if (!response.ok) {
          if (response.status !== 401) {
            setError(data?.error ?? "Impossible de charger les commerces.");
          }
          return;
        }
        setBusinesses(data?.businesses ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            "Impossible de charger les commerces. Vérifiez votre connexion.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(businesses.map((item) => item.category)));
    return [ALL, ...unique.sort((a, b) => a.localeCompare(b, "fr"))];
  }, [businesses]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return businesses.filter((business) => {
      if (category !== ALL && business.category !== category) return false;
      if (!needle) return true;
      return [
        business.name,
        business.category,
        business.description ?? "",
        business.address ?? "",
        business.city ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [businesses, category, query]);

  const selected = useMemo(
    () => businesses.find((business) => business.id === selectedId) ?? null,
    [businesses, selectedId],
  );

  const focusOn = useCallback((latitude: number, longitude: number) => {
    setFocus({ latitude, longitude, zoom: 15 });
    setFocusKey((value) => value + 1);
  }, []);

  const handleSelect = useCallback(
    (businessId: string) => {
      setSelectedId(businessId);
      const target = businesses.find((business) => business.id === businessId);
      if (target) focusOn(target.latitude, target.longitude);
    },
    [businesses, focusOn],
  );

  function handleLocate() {
    if (!("geolocation" in navigator)) {
      toast.error("La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setUserPosition(next);
        setLocating(false);
        focusOn(next.latitude, next.longitude);
        toast.success("Position trouvée — les commerces autour de vous sont sur la carte.");
      },
      (geoError) => {
        setLocating(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          toast.error("Localisation refusée. Autorisez l'accès dans votre navigateur.");
        } else {
          toast.error("Position indisponible pour le moment.");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  async function handleChat(business: Business) {
    if (chatRequestRef.current) return;
    chatRequestRef.current = true;
    setChatLoadingId(business.id);
    try {
      const response = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: business.id }),
      });
      const data = (await response.json().catch(() => null)) as
        | { conversation?: { id: string }; error?: string }
        | null;
      if (!response.ok || !data?.conversation) {
        toast.error(data?.error ?? "Impossible d'ouvrir la discussion.");
        return;
      }
      router.push(`/messages?c=${data.conversation.id}`);
    } catch {
      toast.error("Impossible d'ouvrir la discussion. Vérifiez votre connexion.");
    } finally {
      chatRequestRef.current = false;
      setChatLoadingId(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {/* Map + mobile overlays */}
      <div className="relative min-h-0 flex-1">
        {error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <MapPin className="size-6 text-muted-foreground" />
            <p className="text-sm">{error}</p>
            <Button size="sm" variant="outline" onClick={() => void loadBusinesses()}>
              <RefreshCw />
              Réessayer
            </Button>
          </div>
        ) : (
          <BusinessMap
            businesses={filtered}
            selectedId={selectedId}
            onSelect={handleSelect}
            focus={focus}
            focusKey={focusKey}
            userPosition={userPosition}
          />
        )}

        {loading && !error && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-background/50 backdrop-blur-[2px]">
            <div className="flex items-center gap-2 rounded-full border border-border/70 bg-background/95 px-4 py-2 text-xs shadow-lg">
              <Loader2 className="size-3.5 animate-spin" />
              Chargement des commerces…
            </div>
          </div>
        )}

        {/* Search + filters */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 p-3 sm:p-4">
          <div className="pointer-events-auto mx-auto max-w-xl space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Rechercher un commerce, un quartier…"
                  aria-label="Rechercher un commerce"
                  className="h-11 rounded-full border-border/70 bg-background/95 pl-9 pr-9 shadow-lg shadow-black/5 backdrop-blur"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Effacer la recherche"
                    className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="size-11 shrink-0 rounded-full border-border/70 bg-background/95 shadow-lg shadow-black/5 backdrop-blur"
                onClick={handleLocate}
                disabled={locating}
                aria-label="Afficher les commerces autour de moi"
                title="Autour de moi"
              >
                {locating ? (
                  <Loader2 className="size-[18px] animate-spin" />
                ) : (
                  <LocateFixed className="size-[18px]" />
                )}
              </Button>
            </div>

            {categories.length > 1 && (
              <div className="no-scrollbar pointer-events-auto flex gap-1.5 overflow-x-auto pb-0.5">
                {categories.map((item) => {
                  const active = item === category;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCategory(item)}
                      aria-pressed={active}
                      className={cn(
                        "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border/70 bg-background/95 text-foreground hover:bg-muted",
                      )}
                    >
                      {item === ALL ? ALL : formatCategory(item)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!loading && !error && filtered.length === 0 && (
            <div className="pointer-events-auto mx-auto mt-3 w-fit rounded-full border border-border/70 bg-background/95 px-4 py-2 text-xs text-muted-foreground shadow-lg backdrop-blur">
              Aucun commerce ne correspond à votre recherche.
            </div>
          )}
        </div>

        {/* Mobile detail card */}
        {selected && (
          <div className="absolute inset-x-0 bottom-0 z-20 p-3 lg:hidden">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-5 -top-11 size-9 rounded-full border border-border/70 bg-background/95 shadow-lg backdrop-blur"
              onClick={() => setSelectedId(null)}
              aria-label="Fermer la fiche du commerce"
            >
              <X className="size-4" />
            </Button>
            <BusinessCard
              business={selected}
              onChat={(business) => void handleChat(business)}
              chatLoading={chatLoadingId === selected.id}
              compact
            />
          </div>
        )}
      </div>

      {/* Desktop sidebar */}
      <aside className="hidden w-[360px] shrink-0 flex-col border-l border-border/60 bg-background xl:w-[400px] lg:flex">
        <div className="space-y-1 border-b border-border/60 px-5 py-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
            Carte
          </p>
          <div className="flex items-baseline justify-between gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Commerces autour de vous
            </h1>
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
              {String(filtered.length).padStart(2, "0")}
            </span>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Sélectionnez un commerce sur la carte ou dans la liste pour voir sa
            fiche et lui écrire.
          </p>
        </div>

        {selected ? (
          <div className="border-b border-border/60 p-4">
            <BusinessCard
              business={selected}
              onChat={(business) => void handleChat(business)}
              chatLoading={chatLoadingId === selected.id}
            />
          </div>
        ) : null}

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="flex h-32 items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Chargement…
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 px-6 text-center">
              <Store className="size-5 text-muted-foreground" />
              <p className="text-xs text-muted-foreground">
                Aucun commerce ne correspond à votre recherche.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {filtered.map((business) => {
                const active = business.id === selectedId;
                return (
                  <li key={business.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(business.id)}
                      aria-pressed={active}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "bg-muted"
                          : "hover:bg-muted/60",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-foreground",
                        )}
                      >
                        {business.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((word) => word[0])
                          .join("")
                          .toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium">
                            {business.name}
                          </span>
                          {business.rating !== null && (
                            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                              {business.rating.toFixed(1).replace(".", ",")}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {formatCategory(business.category)}
                          {business.address ? ` · ${business.address}` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
