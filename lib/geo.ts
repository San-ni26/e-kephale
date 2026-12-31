/** Helpers géographiques, tarifaires et catégories partagés client/serveur. */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_KM = 6371;

/** Distance à vol d'oiseau entre deux points (formule de Haversine), en km. */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface DeliveryPricing {
  deliveryBaseFee: number;
  deliveryFeePerKm: number;
}

/**
 * Frais de livraison automatiques (FCFA) : frais de base + prix au km,
 * arrondis au multiple de 25 FCFA le plus proche.
 */
export function computeAutomaticDeliveryFee(
  pricing: DeliveryPricing,
  distanceKm: number,
): number {
  const raw = pricing.deliveryBaseFee + pricing.deliveryFeePerKm * Math.max(0, distanceKm);
  return Math.max(0, Math.round(raw / 25) * 25);
}

/** Formate un montant en FCFA : « 3 500 FCFA ». */
export function formatFcfa(amount: number): string {
  return `${new Intl.NumberFormat("fr-FR").format(Math.round(amount))} FCFA`;
}

/** Formate une distance en km avec une décimale : « 1,4 km ». */
export function formatKm(km: number): string {
  const value = km < 10 ? km.toFixed(1) : String(Math.round(km));
  return `${value.replace(".", ",")} km`;
}

/** Catégories proposées à la création d'un commerce. */
export const BUSINESS_CATEGORIES = [
  { value: "Supermarché", label: "Supermarché" },
  { value: "Restauration", label: "Restaurant / Restauration" },
  { value: "Boutique", label: "Boutique" },
  { value: "Alimentation", label: "Alimentation / Épicerie" },
  { value: "Boulangerie", label: "Boulangerie" },
  { value: "Mode", label: "Mode / Habillement" },
  { value: "Beauté", label: "Beauté / Coiffure" },
  { value: "Tech", label: "Électronique / Tech" },
  { value: "Pharmacie", label: "Pharmacie" },
  { value: "Services", label: "Services" },
  { value: "Autre", label: "Autre" },
] as const;
