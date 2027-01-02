"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Loader2,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Truck,
} from "lucide-react";

import { useAuth } from "@/components/app-shell";
import { BusinessFormDialog } from "@/components/commerce/business-form-dialog";
import { DeliveryRegisterForm } from "@/components/delivery/delivery-register-form";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  CommerceBusinessSummary,
  DeliveryProfileView,
} from "@/lib/types";

export function ActivitySection() {
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id ?? "anonymous";
  const businessesQuery = useCachedQuery<{
    businesses: CommerceBusinessSummary[];
  }>(
    `commerce:list:${userId}`,
    "/api/commerce/businesses",
    {
      staleMs: 60_000,
      realtimeTypes: ["business", "products", "deliverers", "orders", "profile"],
      pollMs: 60_000,
      fallbackError: "Impossible de charger votre activité.",
    },
  );
  const profileQuery = useCachedQuery<{
    deliverer: DeliveryProfileView | null;
  }>(`delivery:profile:${userId}`, "/api/delivery/profile", {
    staleMs: 60_000,
    realtimeTypes: ["profile", "deliverers"],
    pollMs: 60_000,
    fallbackError: "Impossible de charger votre activité.",
  });
  const businesses = businessesQuery.data?.businesses ?? [];
  const profile = profileQuery.data?.deliverer ?? null;
  const loading = businessesQuery.loading || profileQuery.loading;
  const error = businessesQuery.error ?? profileQuery.error;
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">Activité</h2>
          <p className="text-sm text-muted-foreground">
            Ouvrez un compte commercial ou devenez livreur e-Kephale.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/panier">
              <ShoppingBag />
              Panier
            </Link>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/commandes">
              <Truck />
              Commandes
            </Link>
          </Button>
        </div>
      </div>

      {loading ? (
        <Card className="border-border/70 shadow-none">
          <CardContent className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Chargement de votre activité…
          </CardContent>
        </Card>
      ) : error ? (
        <Card className="border-border/70 shadow-none">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm">{error}</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void businessesQuery.refresh();
                void profileQuery.refresh();
              }}
            >
              <RefreshCw />
              Réessayer
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="border-border/70 shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Store className="size-4" />
                Compte commercial
              </CardTitle>
              <CardDescription>
                Supermarché, restaurant, boutique… créez votre vitrine, ajoutez
                vos produits, publiez des vidéos avec « Passer la commande » et
                rattachez vos livreurs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {businesses.length > 0 ? (
                <>
                  <div className="space-y-2">
                    {businesses.map((business) => (
                      <Link
                        key={business.id}
                        href={`/commerce/${business.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3 transition-colors hover:bg-muted/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {business.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {business.productCount} produit(s) ·{" "}
                            {business.delivererCount} livreur(s) ·{" "}
                            {business.pendingOrderCount} commande(s) en attente
                          </p>
                        </div>
                        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                      </Link>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}>
                      <Plus />
                      Nouveau commerce
                    </Button>
                    <Button size="sm" variant="ghost" asChild>
                      <Link href="/commerce">
                        Espace commercial
                        <ArrowRight />
                      </Link>
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    Vous n&apos;avez pas encore de commerce.
                  </p>
                  <Button size="sm" onClick={() => setDialogOpen(true)}>
                    <Plus />
                    Créer mon commerce
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/70 shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Truck className="size-4" />
                Compte livreur
              </CardTitle>
              <CardDescription>
                Prenez des commandes, affichez la distance boutique ↔ client,
                suivez l&apos;itinéraire dans l&apos;app et confirmez les
                livraisons. Un livreur sans boutique associée voit toutes les
                commandes en attente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {profile ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-xs">
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      Espace livreur actif
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {profile.vehicle
                        ? `Véhicule : ${profile.vehicle} · `
                        : ""}
                      {profile.isIndependent
                        ? "Livreur indépendant — toutes les commandes en attente sont visibles."
                        : `Rattaché à ${profile.businesses.length} boutique(s).`}
                    </p>
                    {profile.businesses.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {profile.businesses.map((link) => (
                          <span
                            key={link.delivererId}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[11px]"
                          >
                            {link.businessName}
                            <span className="font-mono font-semibold tracking-[0.12em]">
                              {link.matricule}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <Button asChild>
                    <Link href="/livraison">
                      Ouvrir l&apos;espace livreur
                      <ArrowRight />
                    </Link>
                  </Button>
                </div>
              ) : (
                <DeliveryRegisterForm
                  onRegistered={(nextProfile) => {
                    profileQuery.mutate({ deliverer: nextProfile });
                    router.refresh();
                  }}
                />
              )}
            </CardContent>
          </Card>
        </>
      )}

      <BusinessFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(business) => {
          setDialogOpen(false);
          void businessesQuery.revalidate();
          router.push(`/commerce/${business.id}`);
        }}
      />
    </section>
  );
}
