"use client";

import { useState } from "react";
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

import { useAuth } from "@/components/app-shell";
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
import { useCachedQuery } from "@/hooks/use-cached-query";
import { AppHeaderSlot, useAppHeaderTitle } from "@/lib/app-header-context";
import type { CommerceBusinessSummary } from "@/lib/types";

interface CommerceListPayload {
  businesses: CommerceBusinessSummary[];
}

export function CommerceListPage() {
  const router = useRouter();
  const { user } = useAuth();
  const businessesQuery = useCachedQuery<CommerceListPayload>(
    `commerce:list:${user?.id ?? "anonymous"}`,
    "/api/commerce/businesses",
    {
      staleMs: 60_000,
      realtimeTypes: ["business", "products", "deliverers", "orders", "profile"],
      pollMs: 60_000,
      fallbackError:
        "Impossible de charger vos commerces. Vérifiez votre connexion.",
    },
  );
  const businesses = businessesQuery.data?.businesses ?? [];
  const loading = businessesQuery.loading;
  const error = businessesQuery.error;
  const [dialogOpen, setDialogOpen] = useState(false);

  useAppHeaderTitle({
    subtitle: "Boutiques, produits, livreurs et commandes",
  });

  return (
    <div className="h-full overflow-y-auto">
      <AppHeaderSlot name="actions">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/commandes" aria-label="Mes commandes" title="Mes commandes">
            <ShoppingBag className="size-5" />
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setDialogOpen(true)}
          aria-label="Nouveau commerce"
          title="Nouveau commerce"
        >
          <Plus className="size-5" />
        </Button>
      </AppHeaderSlot>
      <div className="app-page-bottom mx-auto w-full max-w-4xl space-y-4 px-4 pt-4 sm:px-6 sm:pt-6">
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
                onClick={() => void businessesQuery.refresh()}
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
          void businessesQuery.revalidate();
          router.push(`/commerce/${business.id}`);
        }}
      />
    </div>
  );
}
