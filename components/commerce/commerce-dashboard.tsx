"use client";

import dynamic from "next/dynamic";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Loader2,
  LocateFixed,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { formatCategory } from "@/components/map/business-card";
import { CallLink, OrderCard } from "@/components/orders/order-card";
import { useRealtime } from "@/hooks/use-realtime";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_IMAGE_BYTES,
} from "@/lib/product-images";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { requestCurrentPosition } from "@/lib/browser-geo";
import { BUSINESS_CATEGORIES, formatFcfa } from "@/lib/geo";
import { isTrackingOrderStatus } from "@/lib/order-status";
import type {
  CommerceBusinessDetail,
  DelivererEntry,
  DeliveryBilling,
  OrderView,
  ProductSummary,
} from "@/lib/types";

const DeliveryMap = dynamic(
  () =>
    import("@/components/delivery/delivery-map").then((mod) => mod.DeliveryMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-48 w-full items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-xs text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" />
        Chargement de la carte…
      </div>
    ),
  },
);

function toProductSummary(product: ProductSummary): ProductSummary {
  return {
    id: product.id,
    businessId: product.businessId,
    name: product.name,
    description: product.description,
    category: product.category,
    price: product.price,
    isAvailable: product.isAvailable,
    imageUrls: product.imageUrls ?? [],
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

const PRODUCT_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

interface PendingImage {
  id: string;
  file: File;
  previewUrl: string;
}

function ProductFormDialog({
  businessId,
  product,
  onClose,
  onSaved,
}: {
  businessId: string;
  product: ProductSummary | null;
  onClose: () => void;
  onSaved: (product: ProductSummary) => void;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [isAvailable, setIsAvailable] = useState(product?.isAvailable ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const existingImages = product?.imageUrls ?? [];
  const [removedIndexes, setRemovedIndexes] = useState<number[]>([]);
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const keptExisting = existingImages.filter(
    (_, index) => !removedIndexes.includes(index),
  );
  const totalImages = keptExisting.length + pendingImages.length;
  const remainingSlots = MAX_PRODUCT_IMAGES - totalImages;

  function handleSelectFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setError(null);
    const room =
      MAX_PRODUCT_IMAGES -
      existingImages.filter((_, index) => !removedIndexes.includes(index))
        .length -
      pendingImages.length;
    const accepted: PendingImage[] = [];
    const problems: string[] = [];
    for (const file of files) {
      if (!PRODUCT_IMAGE_MIME.has(file.type)) {
        problems.push(`${file.name} : format non autorisé (JPEG, PNG ou WebP).`);
        continue;
      }
      if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
        problems.push(`${file.name} : dépasse 5 Mo.`);
        continue;
      }
      if (accepted.length >= room) {
        problems.push(`Maximum ${MAX_PRODUCT_IMAGES} images par produit.`);
        break;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      accepted.push({ id: crypto.randomUUID(), file, previewUrl });
    }
    if (accepted.length > 0) {
      setPendingImages((current) => [...current, ...accepted]);
    }
    if (problems.length > 0) setError(problems[0]);
  }

  function removePendingImage(id: string) {
    setPendingImages((current) => {
      const target = current.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return current.filter((item) => item.id !== id);
    });
  }

  function removeExistingImage(index: number) {
    setRemovedIndexes((current) =>
      current.includes(index) ? current : [...current, index],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const payload = {
      name,
      description: description || null,
      category: category || null,
      price: Number(price),
      isAvailable,
    };
    if (!Number.isFinite(payload.price) || payload.price <= 0) {
      setError("Indiquez un prix valide en FCFA.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(
        product
          ? `/api/products/${product.id}`
          : `/api/commerce/businesses/${businessId}/products`,
        {
          method: product ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json().catch(() => null)) as
        | { product?: ProductSummary; error?: string }
        | null;
      if (!response.ok || !data?.product) {
        setError(data?.error ?? "Impossible d'enregistrer le produit.");
        return;
      }
      let latest = toProductSummary(data.product);
      let imageError: string | null = null;

      // Supprime les visuels retirés du plus grand index au plus petit pour
      // que les indices restent valides pendant les appels successifs.
      const removals = [...removedIndexes].sort((a, b) => b - a);
      for (const index of removals) {
        try {
          const res = await fetch(
            `/api/products/${latest.id}/images/${index}`,
            { method: "DELETE" },
          );
          const body = (await res.json().catch(() => null)) as
            | { product?: ProductSummary; error?: string }
            | null;
          if (!res.ok || !body?.product) {
            imageError =
              body?.error ?? "Impossible de retirer une image du produit.";
            break;
          }
          latest = toProductSummary(body.product);
        } catch {
          imageError = "Impossible de retirer une image du produit.";
          break;
        }
      }

      for (const pending of pendingImages) {
        if (imageError) break;
        try {
          const form = new FormData();
          form.append("image", pending.file);
          const res = await fetch(`/api/products/${latest.id}/images`, {
            method: "POST",
            body: form,
          });
          const body = (await res.json().catch(() => null)) as
            | { product?: ProductSummary; error?: string }
            | null;
          if (!res.ok || !body?.product) {
            imageError = body?.error ?? "Impossible d'ajouter une image.";
            break;
          }
          latest = toProductSummary(body.product);
        } catch {
          imageError = "Impossible d'ajouter une image.";
          break;
        }
      }

      onSaved(latest);
      if (imageError) {
        toast.error(
          `Produit enregistré, mais les images n'ont pas pu être mises à jour : ${imageError}`,
        );
      } else {
        toast.success(
          product ? "Produit mis à jour." : "Produit ajouté au catalogue.",
        );
      }
    } catch {
      setError("Impossible d'enregistrer le produit. Vérifiez votre connexion.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {product ? "Modifier le produit" : "Ajouter un produit"}
          </DialogTitle>
          <DialogDescription>
            Les produits apparaissent dans votre catalogue et peuvent être liés
            aux vidéos pour afficher « Passer la commande ».
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="space-y-2">
            <Label htmlFor="product-name">Nom du produit</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
              disabled={submitting}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="product-price">Prix (FCFA)</Label>
              <Input
                id="product-price"
                type="number"
                min={1}
                step={1}
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                required
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="product-category">Catégorie (optionnel)</Label>
              <Input
                id="product-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                placeholder="Ex. Boissons"
                maxLength={60}
                disabled={submitting}
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Images du produit</Label>
              <span className="font-mono text-[11px] text-muted-foreground">
                {totalImages}/{MAX_PRODUCT_IMAGES}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {existingImages.map((url, index) =>
                removedIndexes.includes(index) ? null : (
                  <div
                    key={url}
                    className="relative aspect-square overflow-hidden rounded-lg border border-border/70 bg-muted"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`Image ${index + 1} du produit`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeExistingImage(index)}
                      disabled={submitting}
                      className="absolute right-1 top-1 inline-flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm transition-colors hover:bg-destructive hover:text-destructive-foreground disabled:opacity-50"
                      aria-label={`Retirer l'image ${index + 1}`}
                      title="Retirer l'image"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ),
              )}
              {pendingImages.map((image) => (
                <div
                  key={image.id}
                  className="relative aspect-square overflow-hidden rounded-lg border border-primary/40 bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.previewUrl}
                    alt={image.file.name}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 rounded bg-primary px-1.5 py-0.5 text-[9px] font-medium text-primary-foreground">
                    Nouveau
                  </span>
                  <button
                    type="button"
                    onClick={() => removePendingImage(image.id)}
                    disabled={submitting}
                    className="absolute right-1 top-1 inline-flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm transition-colors hover:bg-destructive hover:text-destructive-foreground disabled:opacity-50"
                    aria-label={`Retirer ${image.file.name}`}
                    title="Retirer l'image"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
              {remainingSlots > 0 && (
                <label
                  className={`flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border bg-muted/30 text-[11px] text-muted-foreground transition-colors hover:bg-muted ${
                    submitting ? "pointer-events-none opacity-50" : ""
                  }`}
                >
                  <ImagePlus className="size-5" />
                  Ajouter
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    onChange={handleSelectFiles}
                    disabled={submitting}
                  />
                </label>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              JPEG, PNG ou WebP · 5 Mo max · {MAX_PRODUCT_IMAGES} images max.
              La première image sert de visuel principal.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="product-description">Description</Label>
            <Textarea
              id="product-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              maxLength={500}
              className="resize-none"
              disabled={submitting}
            />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border/70 p-3">
            <div>
              <p className="text-sm font-medium">Disponible à la commande</p>
              <p className="text-[11px] text-muted-foreground">
                Désactivez-le pour le masquer sans le supprimer.
              </p>
            </div>
            <Switch
              checked={isAvailable}
              onCheckedChange={setIsAvailable}
              disabled={submitting}
              aria-label="Disponibilité du produit"
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={submitting || !name.trim()}>
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" />
                  Enregistrement…
                </>
              ) : (
                "Enregistrer"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BusinessSettingsForm({
  business,
  onSaved,
}: {
  business: CommerceBusinessDetail["business"];
  onSaved: (business: CommerceBusinessDetail["business"]) => void;
}) {
  const [name, setName] = useState(business.name);
  const [category, setCategory] = useState(business.category);
  const [description, setDescription] = useState(business.description ?? "");
  const [address, setAddress] = useState(business.address ?? "");
  const [city, setCity] = useState(business.city ?? "");
  const [phone, setPhone] = useState(business.phone ?? "");
  const [latitude, setLatitude] = useState(String(business.latitude));
  const [longitude, setLongitude] = useState(String(business.longitude));
  const [deliveryBilling, setDeliveryBilling] = useState<DeliveryBilling>(
    business.deliveryBilling,
  );
  const [deliveryBaseFee, setDeliveryBaseFee] = useState(
    String(business.deliveryBaseFee),
  );
  const [deliveryFeePerKm, setDeliveryFeePerKm] = useState(
    String(business.deliveryFeePerKm),
  );
  const [isActive, setIsActive] = useState(business.isActive);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLocate() {
    setLocating(true);
    try {
      const point = await requestCurrentPosition();
      setLatitude(point.latitude.toFixed(6));
      setLongitude(point.longitude.toFixed(6));
      toast.success("Position mise à jour.");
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
      phone: phone.trim() || null,
      latitude: Number(latitude.replace(",", ".")),
      longitude: Number(longitude.replace(",", ".")),
      deliveryBilling,
      deliveryBaseFee: Number(deliveryBaseFee),
      deliveryFeePerKm: Number(deliveryFeePerKm),
      isActive,
    };
    if (!Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) {
      setError("Coordonnées invalides.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/commerce/businesses/${business.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as
        | { business?: CommerceBusinessDetail["business"]; error?: string }
        | null;
      if (!response.ok || !data?.business) {
        setError(data?.error ?? "Impossible d'enregistrer la boutique.");
        return;
      }
      toast.success("Boutique mise à jour.");
      onSaved(data.business);
    } catch {
      setError("Impossible d'enregistrer la boutique.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-border/70 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Store className="size-4" />
          Informations de la boutique
        </CardTitle>
        <CardDescription>
          Modifiez vos informations, votre position et le mode de facturation
          de la livraison.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="edit-business-name">Nom</Label>
              <Input
                id="edit-business-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                required
                disabled={saving}
              />
            </div>
            <div className="space-y-2">
              <Label>Type de commerce</Label>
              <Select
                value={category}
                onValueChange={setCategory}
                disabled={saving}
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
              <Label htmlFor="edit-business-phone">Téléphone</Label>
              <Input
                id="edit-business-phone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+223 70 00 00 00"
                disabled={saving}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="edit-business-description">Description</Label>
              <Textarea
                id="edit-business-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                maxLength={500}
                className="resize-none"
                disabled={saving}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-business-address">Adresse</Label>
              <Input
                id="edit-business-address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                maxLength={160}
                disabled={saving}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-business-city">Ville</Label>
              <Input
                id="edit-business-city"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                maxLength={80}
                disabled={saving}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-border/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">Position</p>
                <p className="text-[11px] text-muted-foreground">
                  Utilisée pour la distance et les frais automatiques.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleLocate()}
                disabled={locating || saving}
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
              <Input
                aria-label="Latitude"
                value={latitude}
                onChange={(event) => setLatitude(event.target.value)}
                inputMode="decimal"
                disabled={saving}
              />
              <Input
                aria-label="Longitude"
                value={longitude}
                onChange={(event) => setLongitude(event.target.value)}
                inputMode="decimal"
                disabled={saving}
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border/70 p-3">
            <p className="text-sm font-medium">Facturation livraison</p>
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
            {deliveryBilling === "AUTOMATIC" ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="edit-base" className="text-[11px]">
                    Frais de base (FCFA)
                  </Label>
                  <Input
                    id="edit-base"
                    type="number"
                    min={0}
                    step={25}
                    value={deliveryBaseFee}
                    onChange={(event) => setDeliveryBaseFee(event.target.value)}
                    disabled={saving}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-perkm" className="text-[11px]">
                    Prix par km (FCFA)
                  </Label>
                  <Input
                    id="edit-perkm"
                    type="number"
                    min={0}
                    step={25}
                    value={deliveryFeePerKm}
                    onChange={(event) => setDeliveryFeePerKm(event.target.value)}
                    disabled={saving}
                  />
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Le livreur saisira le montant de la livraison au moment de
                prendre la commande.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border/70 p-3">
            <div>
              <p className="text-sm font-medium">Boutique ouverte</p>
              <p className="text-[11px] text-muted-foreground">
                Désactivez pour suspendre les nouvelles commandes.
              </p>
            </div>
            <Switch
              checked={isActive}
              onCheckedChange={setIsActive}
              disabled={saving}
              aria-label="Boutique ouverte"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !name.trim()}>
              {saving ? (
                <>
                  <Loader2 className="animate-spin" />
                  Enregistrement…
                </>
              ) : (
                <>
                  <Check />
                  Enregistrer
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function CommerceDashboard({ businessId }: { businessId: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<CommerceBusinessDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [productDialog, setProductDialog] = useState<{
    open: boolean;
    product: ProductSummary | null;
  }>({ open: false, product: null });
  const [delivererName, setDelivererName] = useState("");
  const [delivererPhone, setDelivererPhone] = useState("");
  const [addingDeliverer, setAddingDeliverer] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useRealtime(() => setReloadKey((value) => value + 1));

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;

    const load = (initial: boolean) => {
      fetch(`/api/commerce/businesses/${businessId}`, { cache: "no-store" })
        .then(async (response) => {
          const data = (await response.json().catch(() => null)) as
            | (CommerceBusinessDetail & { error?: string })
            | null;
          if (cancelled) return;
          if (!response.ok || !data?.business) {
            if (initial) {
              setError(data?.error ?? "Impossible de charger ce commerce.");
            }
            return;
          }
          setError(null);
          setDetail({
            business: data.business,
            products: data.products,
            deliverers: data.deliverers,
            orders: data.orders,
          });
        })
        .catch(() => {
          if (!cancelled && initial) {
            setError(
              "Impossible de charger ce commerce. Vérifiez votre connexion.",
            );
          }
        })
        .finally(() => {
          if (!cancelled && initial) setLoading(false);
        });
    };

    void load(true);
    // Repli si le flux SSE est indisponible (les événements mettent à jour immédiatement).
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(false);
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [businessId, reloadKey]);

  function updateProduct(saved: ProductSummary) {
    setDetail((current) => {
      if (!current) return current;
      const exists = current.products.some((item) => item.id === saved.id);
      return {
        ...current,
        products: exists
          ? current.products.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current.products],
      };
    });
    setProductDialog({ open: false, product: null });
  }

  async function toggleProduct(product: ProductSummary) {
    try {
      const response = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: !product.isAvailable }),
      });
      const data = (await response.json().catch(() => null)) as
        | { product?: ProductSummary; error?: string }
        | null;
      if (!response.ok || !data?.product) {
        toast.error(data?.error ?? "Impossible de modifier le produit.");
        return;
      }
      updateProduct(data.product);
    } catch {
      toast.error("Impossible de modifier le produit.");
    }
  }

  async function deleteProduct(product: ProductSummary) {
    if (!window.confirm(`Supprimer « ${product.name} » du catalogue ?`)) return;
    try {
      const response = await fetch(`/api/products/${product.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok) {
        toast.error(data?.error ?? "Impossible de supprimer le produit.");
        return;
      }
      setDetail((current) =>
        current
          ? {
              ...current,
              products: current.products.filter((item) => item.id !== product.id),
            }
          : current,
      );
      toast.success("Produit supprimé.");
    } catch {
      toast.error("Impossible de supprimer le produit.");
    }
  }

  async function handleAddDeliverer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddingDeliverer(true);
    try {
      const response = await fetch(
        `/api/commerce/businesses/${businessId}/deliverers`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: delivererName,
            phone: delivererPhone,
          }),
        },
      );
      const data = (await response.json().catch(() => null)) as
        | {
            deliverer?: DelivererEntry;
            linkedAccount?: boolean;
            error?: string;
          }
        | null;
      if (!response.ok || !data?.deliverer) {
        toast.error(data?.error ?? "Impossible d'ajouter le livreur.");
        return;
      }
      const saved = data.deliverer;
      setDetail((current) =>
        current
          ? { ...current, deliverers: [saved, ...current.deliverers] }
          : current,
      );
      setDelivererName("");
      setDelivererPhone("");
      toast.success(
        data.linkedAccount
          ? `Livreur ajouté — matricule ${saved.matricule}. Son compte e-Kephale est déjà lié.`
          : `Livreur ajouté — matricule ${saved.matricule}. Communiquez-le-lui pour qu'il active son espace livreur.`,
        { duration: 8000 },
      );
    } catch {
      toast.error("Impossible d'ajouter le livreur.");
    } finally {
      setAddingDeliverer(false);
    }
  }

  async function removeDeliverer(deliverer: DelivererEntry) {
    if (
      !window.confirm(
        `Retirer ${deliverer.name} (${deliverer.matricule}) de cette boutique ?`,
      )
    ) {
      return;
    }
    try {
      const response = await fetch(`/api/commerce/deliverers/${deliverer.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok) {
        toast.error(data?.error ?? "Impossible de retirer le livreur.");
        return;
      }
      setDetail((current) =>
        current
          ? {
              ...current,
              deliverers: current.deliverers.filter(
                (item) => item.id !== deliverer.id,
              ),
            }
          : current,
      );
      toast.success("Livreur retiré.");
    } catch {
      toast.error("Impossible de retirer le livreur.");
    }
  }

  async function copyMatricule(matricule: string) {
    try {
      await navigator.clipboard.writeText(matricule);
      toast.success(`Matricule ${matricule} copié.`);
    } catch {
      toast.error("Copie impossible sur cet appareil.");
    }
  }

  async function cancelOrder(order: OrderView) {
    if (!window.confirm(`Annuler la commande ${order.reference} ?`)) return;
    setBusyOrderId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cancel",
          reason: "Annulée par la boutique",
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | { order?: OrderView; error?: string }
        | null;
      if (!response.ok || !data?.order) {
        toast.error(data?.error ?? "Impossible d'annuler la commande.");
        return;
      }
      const updated = data.order;
      setDetail((current) =>
        current
          ? {
              ...current,
              orders: current.orders.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : current,
      );
      toast.success("Commande annulée.");
    } catch {
      toast.error("Impossible d'annuler la commande.");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function confirmPickup(order: OrderView) {
    setBusyOrderId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pickup" }),
      });
      const data = (await response.json().catch(() => null)) as
        | { order?: OrderView; error?: string }
        | null;
      if (!response.ok || !data?.order) {
        toast.error(data?.error ?? "Impossible de confirmer la remise du colis.");
        return;
      }
      const updated = data.order;
      setDetail((current) =>
        current
          ? {
              ...current,
              orders: current.orders.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : current,
      );
      toast.success(
        "Colis remis au livreur — il est en route vers le client.",
      );
    } catch {
      toast.error("Impossible de confirmer la remise du colis.");
    } finally {
      setBusyOrderId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement de la boutique…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm">{error ?? "Commerce introuvable."}</p>
        <div className="flex gap-2">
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
          <Button size="sm" variant="ghost" asChild>
            <Link href="/commerce">Retour</Link>
          </Button>
        </div>
      </div>
    );
  }

  const { business, products, deliverers, orders } = detail;
  const pendingOrders = orders.filter((order) => order.status === "PENDING");
  const awaitingHandover = orders.filter(
    (order) => order.status === "AT_BUSINESS",
  );
  const activeOrders = orders.filter((order) =>
    ["ACCEPTED", "AT_BUSINESS", "IN_TRANSIT", "ARRIVED", "DELIVERED"].includes(
      order.status,
    ),
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2 mb-1"
              asChild
            >
              <Link href="/commerce">
                <ArrowLeft />
                Espace commercial
              </Link>
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight">
                {business.name}
              </h1>
              {!business.isActive && (
                <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                  En pause
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatCategory(business.category)}
              {business.city ? ` · ${business.city}` : ""} ·{" "}
              {business.deliveryBilling === "AUTOMATIC"
                ? `Livraison auto (${formatFcfa(business.deliveryBaseFee)} + ${formatFcfa(business.deliveryFeePerKm)}/km)`
                : "Livraison à facturation manuelle"}
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href={`/boutiques/${business.id}`}>
              <Store />
              Voir la boutique
            </Link>
          </Button>
        </div>

        <Tabs defaultValue="orders" className="gap-4">
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="orders">
              Commandes
              {pendingOrders.length > 0 && (
                <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 text-[10px] text-amber-700 dark:text-amber-300">
                  {pendingOrders.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="products">
              Produits · {products.length}
            </TabsTrigger>
            <TabsTrigger value="deliverers">
              Livreurs · {deliverers.length}
            </TabsTrigger>
            <TabsTrigger value="settings">Boutique</TabsTrigger>
          </TabsList>

          <TabsContent value="orders" className="space-y-3">
            {orders.length === 0 ? (
              <Card className="border-dashed border-border/70 shadow-none">
                <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
                  <ShoppingBag className="size-5" />
                  Aucune commande pour le moment.
                </CardContent>
              </Card>
            ) : (
              <>
                {activeOrders.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {activeOrders.length} commande(s) en cours ·{" "}
                    {pendingOrders.length} en attente d&apos;un livreur
                    {awaitingHandover.length > 0
                      ? ` · ${awaitingHandover.length} remise(s) de colis à confirmer`
                      : ""}
                  </p>
                )}
                {orders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    role="commerce"
                    highlighted={
                      order.status === "PENDING" ||
                      order.status === "AT_BUSINESS"
                    }
                    actions={
                      <>
                        {order.status === "AT_BUSINESS" && (
                          <Button
                            size="sm"
                            onClick={() => void confirmPickup(order)}
                            disabled={busyOrderId === order.id}
                          >
                            {busyOrderId === order.id ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <CheckCircle2 />
                            )}
                            Colis remis au livreur
                          </Button>
                        )}
                        {order.status === "AT_BUSINESS" && (
                          <span className="text-[11px] text-muted-foreground">
                            Confirmez la remise pour déclencher le trajet vers
                            le client.
                          </span>
                        )}
                        {order.customer.phone && (
                          <CallLink
                            phone={order.customer.phone}
                            label="Appeler le client"
                          />
                        )}
                        {order.viewer.canCancel && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void cancelOrder(order)}
                            disabled={busyOrderId === order.id}
                          >
                            {busyOrderId === order.id && (
                              <Loader2 className="animate-spin" />
                            )}
                            Annuler la commande
                          </Button>
                        )}
                      </>
                    }
                  >
                    {isTrackingOrderStatus(order.status) && (
                      <div className="mt-3 space-y-2">
                        <DeliveryMap
                          business={{
                            name: order.business.name,
                            latitude: order.business.latitude,
                            longitude: order.business.longitude,
                          }}
                          destination={{
                            latitude: order.deliveryLatitude,
                            longitude: order.deliveryLongitude,
                          }}
                          courier={
                            order.delivererLatitude !== null &&
                            order.delivererLongitude !== null
                              ? {
                                  latitude: order.delivererLatitude,
                                  longitude: order.delivererLongitude,
                                }
                              : null
                          }
                          status={order.status}
                          className="h-48"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>
                            {order.status === "ACCEPTED" ||
                            order.status === "AT_BUSINESS"
                              ? "Livreur en route vers la boutique"
                              : "Livreur en route vers le client"}
                          </span>
                          <span>Suivi en direct · actualisation 5 s</span>
                        </div>
                      </div>
                    )}
                  </OrderCard>
                ))}
              </>
            )}
          </TabsContent>

          <TabsContent value="products" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Les produits disponibles sont commandables depuis la boutique et
                les reels associés.
              </p>
              <Button
                size="sm"
                onClick={() =>
                  setProductDialog({ open: true, product: null })
                }
              >
                <Plus />
                Ajouter
              </Button>
            </div>
            {products.length === 0 ? (
              <Card className="border-dashed border-border/70 shadow-none">
                <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
                  <Package className="size-5" />
                  Votre catalogue est vide. Ajoutez votre premier produit.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {products.map((product) => (
                  <Card
                    key={product.id}
                    className="border-border/70 shadow-none"
                  >
                    <CardContent className="space-y-3 p-4">
                      {product.imageUrls.length > 0 && (
                        <div className="aspect-[16/10] overflow-hidden rounded-lg border border-border/60 bg-muted">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={product.imageUrls[0]}
                            alt={product.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {product.name}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {product.category ?? "Sans catégorie"}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-sm font-semibold">
                          {formatFcfa(product.price)}
                        </span>
                      </div>
                      {product.description && (
                        <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                          {product.description}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <Switch
                            size="sm"
                            checked={product.isAvailable}
                            onCheckedChange={() => void toggleProduct(product)}
                            aria-label={`Disponibilité de ${product.name}`}
                          />
                          {product.isAvailable ? "Disponible" : "Masqué"}
                        </label>
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            onClick={() =>
                              setProductDialog({ open: true, product })
                            }
                            aria-label={`Modifier ${product.name}`}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-destructive hover:text-destructive"
                            onClick={() => void deleteProduct(product)}
                            aria-label={`Supprimer ${product.name}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="deliverers" className="space-y-4">
            <Card className="border-border/70 shadow-none">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Truck className="size-4" />
                  Ajouter un livreur
                </CardTitle>
                <CardDescription>
                  Un matricule unique de 5 caractères est généré automatiquement.
                  Le livreur l&apos;utilise dans Paramètres → Devenir livreur
                  pour relier son compte à votre boutique.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={handleAddDeliverer}
                  className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                >
                  <div className="space-y-2">
                    <Label htmlFor="deliverer-name">Nom du livreur</Label>
                    <Input
                      id="deliverer-name"
                      value={delivererName}
                      onChange={(event) => setDelivererName(event.target.value)}
                      placeholder="Ex. Moussa Traoré"
                      required
                      disabled={addingDeliverer}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="deliverer-phone">Téléphone</Label>
                    <Input
                      id="deliverer-phone"
                      type="tel"
                      inputMode="tel"
                      value={delivererPhone}
                      onChange={(event) => setDelivererPhone(event.target.value)}
                      placeholder="+223 70 00 00 00"
                      required
                      disabled={addingDeliverer}
                    />
                  </div>
                  <Button type="submit" disabled={addingDeliverer}>
                    {addingDeliverer ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Plus />
                    )}
                    Ajouter
                  </Button>
                </form>
              </CardContent>
            </Card>

            {deliverers.length === 0 ? (
              <Card className="border-dashed border-border/70 shadow-none">
                <CardContent className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
                  <Truck className="size-5" />
                  Aucun livreur rattaché à cette boutique.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                {deliverers.map((deliverer) => (
                  <Card
                    key={deliverer.id}
                    className="border-border/70 shadow-none"
                  >
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {deliverer.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {deliverer.phone}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void copyMatricule(deliverer.matricule)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-xs font-semibold tracking-[0.14em] transition-colors hover:bg-muted"
                          title="Copier le matricule"
                        >
                          {deliverer.matricule}
                          <Copy className="size-3" />
                        </button>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] ${
                            deliverer.linked
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {deliverer.linked ? "Compte lié" : "À relier"}
                        </span>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 text-destructive hover:text-destructive"
                          onClick={() => void removeDeliverer(deliverer)}
                          aria-label={`Retirer ${deliverer.name}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="settings">
            <BusinessSettingsForm
              key={business.id}
              business={business}
              onSaved={(updated) => {
                setDetail((current) =>
                  current ? { ...current, business: updated } : current,
                );
                router.refresh();
              }}
            />
          </TabsContent>
        </Tabs>
      </div>

      {productDialog.open && (
        <ProductFormDialog
          businessId={businessId}
          product={productDialog.product}
          onClose={() => setProductDialog({ open: false, product: null })}
          onSaved={updateProduct}
        />
      )}
    </div>
  );
}
