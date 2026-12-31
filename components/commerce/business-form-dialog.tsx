"use client";

import { useState, type FormEvent } from "react";
import { Loader2, LocateFixed, Store } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { requestCurrentPosition } from "@/lib/browser-geo";
import { BUSINESS_CATEGORIES } from "@/lib/geo";
import type { DeliveryBilling } from "@/lib/types";

export interface CreatedBusiness {
  id: string;
  name: string;
}

const DEFAULT_LAT = "12.6392";
const DEFAULT_LNG = "-8.0029";

interface BusinessFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (business: CreatedBusiness) => void;
}

export function BusinessFormDialog({
  open,
  onOpenChange,
  onCreated,
}: BusinessFormDialogProps) {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Boutique");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Bamako");
  const [phone, setPhone] = useState("");
  const [latitude, setLatitude] = useState(DEFAULT_LAT);
  const [longitude, setLongitude] = useState(DEFAULT_LNG);
  const [deliveryBilling, setDeliveryBilling] =
    useState<DeliveryBilling>("AUTOMATIC");
  const [deliveryBaseFee, setDeliveryBaseFee] = useState("500");
  const [deliveryFeePerKm, setDeliveryFeePerKm] = useState("200");
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName("");
    setCategory("Boutique");
    setDescription("");
    setAddress("");
    setCity("Bamako");
    setPhone("");
    setLatitude(DEFAULT_LAT);
    setLongitude(DEFAULT_LNG);
    setDeliveryBilling("AUTOMATIC");
    setDeliveryBaseFee("500");
    setDeliveryFeePerKm("200");
    setError(null);
    setSubmitting(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next && submitting) return;
    if (!next) reset();
    onOpenChange(next);
  }

  async function handleLocate() {
    setLocating(true);
    try {
      const point = await requestCurrentPosition();
      setLatitude(point.latitude.toFixed(6));
      setLongitude(point.longitude.toFixed(6));
      toast.success("Position de la boutique mise à jour.");
    } catch (locateError) {
      toast.error((locateError as Error).message);
    } finally {
      setLocating(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const payload = {
      name,
      category,
      description: description || null,
      address: address || null,
      city: city || null,
      phone: (phone || user?.phone || "").trim(),
      latitude: Number(latitude.replace(",", ".")),
      longitude: Number(longitude.replace(",", ".")),
      deliveryBilling,
      deliveryBaseFee: Number(deliveryBaseFee),
      deliveryFeePerKm: Number(deliveryFeePerKm),
    };

    if (!Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) {
      setError("Coordonnées invalides. Utilisez le bouton de localisation.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/commerce/businesses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as
        | { business?: CreatedBusiness; error?: string }
        | null;
      if (!response.ok || !data?.business) {
        setError(data?.error ?? "Impossible de créer le commerce.");
        return;
      }
      reset();
      toast.success("Votre compte commercial est prêt !");
      onCreated(data.business);
    } catch {
      setError("Impossible de créer le commerce. Vérifiez votre connexion.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Store className="size-5" />
            Créer un compte commercial
          </DialogTitle>
          <DialogDescription>
            Renseignez les informations de votre boutique. Vous pourrez ensuite
            ajouter des produits, des livreurs et publier des vidéos.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="business-name">Nom de la boutique</Label>
              <Input
                id="business-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ex. Supermarché du Marché"
                maxLength={80}
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-2">
              <Label>Type de commerce</Label>
              <Select
                value={category}
                onValueChange={setCategory}
                disabled={submitting}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BUSINESS_CATEGORIES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="business-phone">Téléphone de la boutique</Label>
              <Input
                id="business-phone"
                type="tel"
                inputMode="tel"
                value={phone || user?.phone || ""}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+223 70 00 00 00"
                required
                disabled={submitting}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="business-description">Description</Label>
              <Textarea
                id="business-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ce que propose votre commerce…"
                rows={2}
                maxLength={500}
                className="resize-none"
                disabled={submitting}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="business-address">Adresse</Label>
              <Input
                id="business-address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="Rue, quartier"
                maxLength={160}
                disabled={submitting}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="business-city">Ville</Label>
              <Input
                id="business-city"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="Bamako"
                maxLength={80}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-border/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">Position de la boutique</p>
                <p className="text-[11px] text-muted-foreground">
                  Sert à calculer la distance et les frais de livraison.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleLocate()}
                disabled={locating || submitting}
              >
                {locating ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <LocateFixed />
                )}
                Me localiser
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="business-lat" className="text-[11px]">
                  Latitude
                </Label>
                <Input
                  id="business-lat"
                  value={latitude}
                  onChange={(event) => setLatitude(event.target.value)}
                  inputMode="decimal"
                  disabled={submitting}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="business-lng" className="text-[11px]">
                  Longitude
                </Label>
                <Input
                  id="business-lng"
                  value={longitude}
                  onChange={(event) => setLongitude(event.target.value)}
                  inputMode="decimal"
                  disabled={submitting}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border/70 p-3">
            <div>
              <p className="text-sm font-medium">Facturation de la livraison</p>
              <p className="text-[11px] text-muted-foreground">
                Automatique : frais calculés selon la distance. Manuelle : le
                livreur saisit le montant à la prise de commande.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDeliveryBilling("AUTOMATIC")}
                aria-pressed={deliveryBilling === "AUTOMATIC"}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  deliveryBilling === "AUTOMATIC"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border hover:bg-muted"
                }`}
              >
                Automatique
              </button>
              <button
                type="button"
                onClick={() => setDeliveryBilling("MANUAL")}
                aria-pressed={deliveryBilling === "MANUAL"}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  deliveryBilling === "MANUAL"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border hover:bg-muted"
                }`}
              >
                Manuelle
              </button>
            </div>
            {deliveryBilling === "AUTOMATIC" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="business-base" className="text-[11px]">
                    Frais de base (FCFA)
                  </Label>
                  <Input
                    id="business-base"
                    type="number"
                    min={0}
                    step={25}
                    value={deliveryBaseFee}
                    onChange={(event) => setDeliveryBaseFee(event.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="business-perkm" className="text-[11px]">
                    Prix par km (FCFA)
                  </Label>
                  <Input
                    id="business-perkm"
                    type="number"
                    min={0}
                    step={25}
                    value={deliveryFeePerKm}
                    onChange={(event) => setDeliveryFeePerKm(event.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={submitting}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={submitting || !name.trim()}>
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" />
                  Création…
                </>
              ) : (
                "Créer mon commerce"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
