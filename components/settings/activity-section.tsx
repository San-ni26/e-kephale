"use client";

import { useEffect, useState } from "react";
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

import { BusinessFormDialog } from "@/components/commerce/business-form-dialog";
import { DeliveryRegisterForm } from "@/components/delivery/delivery-register-form";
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
  const [businesses, setBusinesses] = useState<CommerceBusinessSummary[]>([]);
  const [profile, setProfile] = useState<DeliveryProfileView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/commerce/businesses", { cache: "no-store" }),
      fetch("/api/delivery/profile", { cache: "no-store" }),
    ])
      .then(async ([businessesResponse, profileResponse]) => {
        const businessesData = (await businessesResponse
          .json()
          .catch(() => null)) as
          | { businesses?: CommerceBusinessSummary[]; error?: string }
          | null;
        const profileData = (await profileResponse.json().catch(() => null)) as
          | { deliverer?: DeliveryProfileView | null; error?: string }
          | null;
        if (cancelled) return;
        if (!businessesResponse.ok) {
          setError(
            businessesData?.error ?? "Impossible de charger votre activité.",
          );
          return;
        }
        setBusinesses(businessesData?.businesses ?? []);
        setProfile(profileData?.deliverer ?? null);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Impossible de charger votre activité.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Activité</h2>
          <p className="text-sm text-muted-foreground">
            Ouvrez un compte commercial ou devenez livreur e-Kephale.
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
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
                setError(null);
                setLoading(true);
                setReloadKey((value) => value + 1);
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
                    setProfile(nextProfile);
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
          router.push(`/commerce/${business.id}`);
        }}
      />
    </section>
  );
}
