"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Truck,
} from "lucide-react";

import { BusinessFormDialog } from "@/components/commerce/business-form-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCategory } from "@/components/map/business-card";
import type { CommerceBusinessSummary } from "@/lib/types";

export function CommerceListPage() {
  const router = useRouter();
  const [businesses, setBusinesses] = useState<CommerceBusinessSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/commerce/businesses", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { businesses?: CommerceBusinessSummary[]; error?: string }
          | null;
        if (cancelled) return;
        if (!response.ok) {
          setError(data?.error ?? "Impossible de charger vos commerces.");
          return;
        }
        setBusinesses(data?.businesses ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Impossible de charger vos commerces. Vérifiez votre connexion.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Activité
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              Espace commercial
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Gérez vos boutiques, vos produits, vos livreurs et vos commandes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/commandes">
                <ShoppingBag />
                Mes commandes
              </Link>
            </Button>
            <Button onClick={() => setDialogOpen(true)}>
              <Plus />
              Nouveau commerce
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Chargement de vos commerces…
          </div>
        ) : error ? (
          <Card className="border-border/70 shadow-none">
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm">{error}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => router.refresh()}
              >
                <RefreshCw />
                Réessayer
              </Button>
            </CardContent>
          </Card>
        ) : businesses.length === 0 ? (
          <Card className="border-dashed border-border/70 shadow-none">
            <CardHeader className="items-center text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted">
                <Store className="size-5" />
              </span>
              <CardTitle className="text-base">
                Ouvrez votre compte commercial
              </CardTitle>
              <CardDescription>
                Ajoutez votre boutique, publiez vos produits et confiez vos
                livraisons à vos livreurs.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-center pb-8">
              <Button onClick={() => setDialogOpen(true)}>
                <Plus />
                Créer mon commerce
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {businesses.map((business) => (
              <Card key={business.id} className="border-border/70 shadow-none">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">
                        {business.name}
                      </CardTitle>
                      <CardDescription className="mt-1 text-xs">
                        {formatCategory(business.category)}
                        {business.city ? ` · ${business.city}` : ""}
                      </CardDescription>
                    </div>
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
                      <Store className="size-4" />
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-border/70 p-2.5">
                      <p className="flex items-center gap-1.5 text-muted-foreground">
                        <Package className="size-3.5" />
                        Produits
                      </p>
                      <p className="mt-1 text-lg font-semibold">
                        {business.productCount}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/70 p-2.5">
                      <p className="flex items-center gap-1.5 text-muted-foreground">
                        <Truck className="size-3.5" />
                        Livreurs
                      </p>
                      <p className="mt-1 text-lg font-semibold">
                        {business.delivererCount}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {business.pendingOrderCount} en attente ·{" "}
                      {business.activeOrderCount} en cours
                    </span>
                    {!business.isActive && (
                      <span className="rounded-full border border-border px-2 py-0.5 text-[10px]">
                        En pause
                      </span>
                    )}
                  </div>
                  <Button className="w-full" variant="outline" asChild>
                    <Link href={`/commerce/${business.id}`}>
                      Gérer la boutique
                      <ArrowRight />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <BusinessFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(business) => {
          setDialogOpen(false);
          router.push(`/commerce/${business.id}`);
        }}
      />
    </div>
  );
}
