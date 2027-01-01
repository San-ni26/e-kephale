import { z } from "zod";

/** Removes common separators and converts `00` prefixes to `+`. */
export function normalizePhone(raw: string): string {
  let value = raw.replace(/[\s\-().]/g, "");
  if (value.startsWith("00")) value = `+${value.slice(2)}`;
  return value;
}

export function isValidPhone(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}

export function isEmailIdentifier(identifier: string): boolean {
  return identifier.includes("@");
}

/**
 * Extrait les chiffres significatifs d'une recherche par numéro de téléphone.
 * Retourne `null` si la saisie n'est pas un numéro ou contient moins de
 * 7 chiffres. Les séparateurs sont ignorés et le préfixe `00` est retiré.
 */
export function phoneSearchDigits(query: string): string | null {
  const trimmed = query.trim();
  if (!/^[+\d\s().-]+$/.test(trimmed)) return null;

  let queryDigits = trimmed.replace(/\D/g, "");
  if (queryDigits.length < 7) return null;
  if (queryDigits.startsWith("00")) queryDigits = queryDigits.slice(2);
  return queryDigits;
}

/**
 * Indique si une recherche saisie correspond à un numéro de téléphone.
 * Accepte un numéro complet ou local (au moins 7 chiffres), avec ou sans
 * indicatif, espaces ou séparateurs : « 70 00 00 04 » correspond à
 * « +22370000004 ».
 */
export function phoneMatchesQuery(
  phone: string | null | undefined,
  query: string,
): boolean {
  if (!phone) return false;
  const queryDigits = phoneSearchDigits(query);
  if (!queryDigits) return false;
  return phone.replace(/\D/g, "").endsWith(queryDigits);
}

export const emailSchema = z
  .string()
  .trim()
  .min(1, "L'adresse e-mail est requise.")
  .max(254, "L'adresse e-mail est trop longue.")
  .transform((value) => value.toLowerCase())
  .pipe(z.email("Adresse e-mail invalide."));

export const phoneSchema = z
  .string()
  .trim()
  .min(1, "Le numéro de téléphone est requis.")
  .transform(normalizePhone)
  .refine(
    isValidPhone,
    "Numéro de téléphone invalide. Utilisez le format international avec l'indicatif du pays (Mali : +223), ex. +223 70 00 00 01.",
  );

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Le nom doit contenir au moins 2 caractères.")
  .max(80, "Le nom est trop long.");

export const passwordSchema = z
  .string()
  .min(8, "Le mot de passe doit contenir au moins 8 caractères.")
  .max(128, "Le mot de passe est trop long.")
  .regex(/[A-Za-z]/, "Le mot de passe doit contenir au moins une lettre.")
  .regex(/[0-9]/, "Le mot de passe doit contenir au moins un chiffre.");

export const registerSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    phone: phoneSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Veuillez confirmer le mot de passe."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Les mots de passe ne correspondent pas.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Saisissez votre e-mail ou votre numéro de téléphone.")
    .max(254, "Identifiant trop long."),
  password: z.string().min(1, "Le mot de passe est requis.").max(128),
});

export const bioSchema = z
  .string()
  .trim()
  .max(160, "La bio est trop longue (160 caractères max).")
  .nullable();

export const profileUpdateSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  bio: bioSchema
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null)),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Le mot de passe actuel est requis."),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Veuillez confirmer le nouveau mot de passe."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Les mots de passe ne correspondent pas.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Le nouveau mot de passe doit être différent du mot de passe actuel.",
    path: ["newPassword"],
  });

export const reelCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Le commentaire ne peut pas être vide.")
    .max(500, "Le commentaire est trop long (500 caractères max)."),
});

export const messageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Le message ne peut pas être vide.")
    .max(2000, "Le message est trop long (2000 caractères max)."),
});

export const conversationCreateSchema = z
  .object({
    businessId: z.string().min(1).max(64).optional(),
    userId: z.string().min(1).max(64).optional(),
  })
  .refine(
    (value) => Boolean(value.businessId) !== Boolean(value.userId),
    { message: "Indiquez un commerce ou un utilisateur." },
  );

// ── Commerce, produits, livreurs et commandes ────────────────────────────────

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Texte trop long (${max} caractères max).`)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

const optionalPhoneSchema = z
  .preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? null : value,
    z.union([phoneSchema, z.null(), z.undefined()]),
  )
  .transform((value) => value ?? null);

export const latitudeSchema = z
  .number({ error: "Latitude invalide." })
  .finite("Latitude invalide.")
  .min(-90, "Latitude invalide.")
  .max(90, "Latitude invalide.");

export const longitudeSchema = z
  .number({ error: "Longitude invalide." })
  .finite("Longitude invalide.")
  .min(-180, "Longitude invalide.")
  .max(180, "Longitude invalide.");

export const deliveryBillingSchema = z.enum(["AUTOMATIC", "MANUAL"], {
  error: "Mode de facturation invalide.",
});

const businessFields = {
  name: z
    .string()
    .trim()
    .min(2, "Le nom du commerce doit contenir au moins 2 caractères.")
    .max(80, "Le nom du commerce est trop long."),
  category: z
    .string()
    .trim()
    .min(2, "Choisissez une catégorie pour votre commerce.")
    .max(40, "Catégorie trop longue."),
  description: optionalText(500),
  address: optionalText(160),
  city: optionalText(80),
  phone: optionalPhoneSchema,
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  deliveryBilling: deliveryBillingSchema,
  deliveryBaseFee: z
    .number({ error: "Frais de base invalides." })
    .int("Les frais de base doivent être un montant entier.")
    .min(0, "Les frais de base ne peuvent pas être négatifs.")
    .max(100_000, "Frais de base trop élevés."),
  deliveryFeePerKm: z
    .number({ error: "Prix au kilomètre invalide." })
    .int("Le prix au kilomètre doit être un montant entier.")
    .min(0, "Le prix au kilomètre ne peut pas être négatif.")
    .max(100_000, "Prix au kilomètre trop élevé."),
};

export const businessCreateSchema = z.object(businessFields);

export const businessUpdateSchema = z.object({
  ...businessFields,
  isActive: z.boolean().optional(),
});

export const productCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom du produit doit contenir au moins 2 caractères.")
    .max(100, "Le nom du produit est trop long."),
  description: optionalText(500),
  category: optionalText(60),
  price: z
    .number({ error: "Prix invalide." })
    .int("Le prix doit être un montant entier en FCFA.")
    .min(1, "Le prix doit être supérieur à 0 FCFA.")
    .max(10_000_000, "Prix trop élevé."),
  isAvailable: z.boolean().default(true),
});

export const productUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom du produit doit contenir au moins 2 caractères.")
    .max(100, "Le nom du produit est trop long.")
    .optional(),
  description: z.string().trim().max(500).nullable().optional(),
  category: z.string().trim().max(60).nullable().optional(),
  price: z
    .number({ error: "Prix invalide." })
    .int("Le prix doit être un montant entier en FCFA.")
    .min(1, "Le prix doit être supérieur à 0 FCFA.")
    .max(10_000_000, "Prix trop élevé.")
    .optional(),
  isAvailable: z.boolean().optional(),
});

export const delivererCreateSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
});

export const matriculeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z0-9]{5}$/,
    "Le matricule doit contenir exactement 5 caractères (lettres ou chiffres).",
  );

export const deliveryRegisterSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("independent"),
    vehicle: optionalText(40),
  }),
  z.object({
    mode: z.literal("matricule"),
    matricule: matriculeSchema,
    vehicle: optionalText(40),
  }),
]);

export const orderCreateSchema = z
  .object({
    items: z
      .array(
        z.object({
          productId: z.string().min(1, "Produit invalide.").max(64),
          quantity: z
            .number({ error: "Quantité invalide." })
            .int("Quantité invalide.")
            .min(1, "La quantité doit être au moins 1.")
            .max(99, "Quantité maximale atteinte (99)."),
        }),
      )
      .min(1, "Votre panier est vide.")
      .max(50, "Trop d'articles dans la commande."),
    deliveryAddress: z
      .string()
      .trim()
      .min(5, "Indiquez une adresse de livraison précise.")
      .max(200, "Adresse trop longue."),
    deliveryCity: optionalText(80),
    deliveryPhone: phoneSchema,
    deliveryNote: optionalText(300),
    latitude: latitudeSchema,
    longitude: longitudeSchema,
  })
  .refine(
    (data) =>
      new Set(data.items.map((item) => item.productId)).size === data.items.length,
    { message: "Un produit ne peut apparaître qu'une seule fois.", path: ["items"] },
  );

export const orderActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("accept"),
    deliveryFee: z
      .number({ error: "Montant de livraison invalide." })
      .int("Le montant de livraison doit être un entier en FCFA.")
      .min(0, "Le montant de livraison ne peut pas être négatif.")
      .max(1_000_000, "Montant de livraison trop élevé.")
      .optional(),
  }),
  z.object({ action: z.literal("pickup") }),
  z.object({ action: z.literal("at_business") }),
  z.object({ action: z.literal("arrive") }),
  z.object({ action: z.literal("deliver") }),
  z.object({ action: z.literal("complete") }),
  z.object({ action: z.literal("release") }),
  z.object({
    action: z.literal("cancel"),
    reason: z
      .string()
      .trim()
      .max(300, "Motif trop long (300 caractères max).")
      .optional(),
  }),
]);

export const orderLocationSchema = z.object({
  latitude: latitudeSchema,
  longitude: longitudeSchema,
});

export const routeQuerySchema = z.object({
  fromLat: z.coerce
    .number({ error: "Latitude de départ invalide." })
    .finite("Latitude de départ invalide.")
    .min(-90, "Latitude de départ invalide.")
    .max(90, "Latitude de départ invalide."),
  fromLon: z.coerce
    .number({ error: "Longitude de départ invalide." })
    .finite("Longitude de départ invalide.")
    .min(-180, "Longitude de départ invalide.")
    .max(180, "Longitude de départ invalide."),
  toLat: z.coerce
    .number({ error: "Latitude d'arrivée invalide." })
    .finite("Latitude d'arrivée invalide.")
    .min(-90, "Latitude d'arrivée invalide.")
    .max(90, "Latitude d'arrivée invalide."),
  toLon: z.coerce
    .number({ error: "Longitude d'arrivée invalide." })
    .finite("Longitude d'arrivée invalide.")
    .min(-180, "Longitude d'arrivée invalide.")
    .max(180, "Longitude d'arrivée invalide."),
});

export function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Données invalides.";
}

export interface ApiIssue {
  path: string;
  message: string;
}

export function toApiIssues(error: z.ZodError): ApiIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}
