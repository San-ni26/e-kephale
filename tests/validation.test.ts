import assert from "node:assert/strict";
import { test } from "node:test";

import {
  businessCreateSchema,
  conversationCreateSchema,
  emailSchema,
  isEmailIdentifier,
  isValidPhone,
  normalizePhone,
  passwordSchema,
  phoneMatchesQuery,
  phoneSearchDigits,
  phoneSchema,
  productCreateSchema,
  registerSchema,
  reelCommentSchema,
} from "../lib/validation";

test("normalizePhone : supprime séparateurs et convertit 00 en +", () => {
  assert.equal(normalizePhone("+223 70-00.00 01"), "+22370000001");
  assert.equal(normalizePhone("0022370000001"), "+22370000001");
});

test("isValidPhone : format international uniquement", () => {
  assert.equal(isValidPhone("+22370000001"), true);
  assert.equal(isValidPhone("70000001"), false);
  assert.equal(isValidPhone("+223"), false);
});

test("phoneSearchDigits : extrait le suffixe numérique exploitable", () => {
  assert.equal(phoneSearchDigits("70 00 00 04"), "70000004");
  assert.equal(phoneSearchDigits("+223 70 00 00 04"), "22370000004");
  assert.equal(phoneSearchDigits("00223 70 00 00 04"), "22370000004");
  assert.equal(phoneSearchDigits("700000"), null);
  assert.equal(phoneSearchDigits("Café"), null);
  assert.equal(phoneSearchDigits(""), null);
});

test("phoneMatchesQuery : recherche par numéro complet (7 chiffres min.)", () => {
  assert.equal(phoneMatchesQuery("+22370000004", "70000004"), true);
  assert.equal(phoneMatchesQuery("+22370000004", "+223 70 00 00 04"), true);
  assert.equal(phoneMatchesQuery("+22370000004", "00223 70 00 00 04"), true);
  assert.equal(phoneMatchesQuery("+22370000004", "00 00 00 4"), true);
  assert.equal(phoneMatchesQuery("+22370000004", "70 00 00 04"), true);
  assert.equal(phoneMatchesQuery("+22370000004", "700000"), false);
  assert.equal(phoneMatchesQuery("+22370000004", "79000004"), false);
  assert.equal(phoneMatchesQuery("+22370000004", "Café"), false);
  assert.equal(phoneMatchesQuery(null, "70000004"), false);
});

test("isEmailIdentifier", () => {
  assert.equal(isEmailIdentifier("demo@ekephale.app"), true);
  assert.equal(isEmailIdentifier("+22370000001"), false);
});

test("emailSchema : trim et minuscules", () => {
  assert.equal(emailSchema.parse("  Demo@E-Kephale.App "), "demo@e-kephale.app");
  assert.throws(() => emailSchema.parse("pas-un-email"));
});

test("phoneSchema : accepte un numéro malien formaté", () => {
  assert.equal(phoneSchema.parse("+223 70 00 00 01"), "+22370000001");
  assert.throws(() => phoneSchema.parse("123"));
});

test("passwordSchema : 8 caractères minimum, lettre et chiffre", () => {
  assert.equal(passwordSchema.safeParse("Demo1234!").success, true);
  assert.equal(passwordSchema.safeParse("abcdefgh").success, false);
  assert.equal(passwordSchema.safeParse("12345678").success, false);
  assert.equal(passwordSchema.safeParse("Aa1").success, false);
});

test("registerSchema : confirmation du mot de passe obligatoire", () => {
  const base = {
    name: "Jean Mballa",
    email: "jean@example.com",
    phone: "+22370000001",
    password: "Demo1234!",
    confirmPassword: "Demo1234!",
  };
  assert.equal(registerSchema.safeParse(base).success, true);
  assert.equal(
    registerSchema.safeParse({ ...base, confirmPassword: "Autre1234!" }).success,
    false,
  );
});

test("productCreateSchema : prix entier positif en FCFA, disponible par défaut", () => {
  const parsed = productCreateSchema.parse({
    name: "Attiéké",
    price: 1,
  });
  assert.equal(parsed.price, 1);
  assert.equal(parsed.isAvailable, true);
  assert.equal(
    productCreateSchema.safeParse({ name: "Attiéké", price: 0 }).success,
    false,
  );
  assert.equal(
    productCreateSchema.safeParse({ name: "Attiéké", price: 12.5 }).success,
    false,
  );
});

test("businessCreateSchema : coordonnées bornées", () => {
  const base = {
    name: "Boutique Kephale",
    category: "Boutique",
    latitude: 12.6392,
    longitude: -8.0029,
    deliveryBilling: "AUTOMATIC",
    deliveryBaseFee: 500,
    deliveryFeePerKm: 200,
  };
  assert.equal(businessCreateSchema.safeParse(base).success, true);
  assert.equal(
    businessCreateSchema.safeParse({ ...base, latitude: 90.1 }).success,
    false,
  );
  assert.equal(
    businessCreateSchema.safeParse({ ...base, longitude: -180.1 }).success,
    false,
  );
});

test("conversationCreateSchema : commerce ou utilisateur, jamais les deux", () => {
  assert.equal(
    conversationCreateSchema.safeParse({ businessId: "biz_1" }).success,
    true,
  );
  assert.equal(
    conversationCreateSchema.safeParse({ userId: "user_1" }).success,
    true,
  );
  assert.equal(conversationCreateSchema.safeParse({}).success, false);
  assert.equal(
    conversationCreateSchema.safeParse({ businessId: "biz_1", userId: "user_1" })
      .success,
    false,
  );
});

test("reelCommentSchema : trim et limite de longueur", () => {
  assert.equal(reelCommentSchema.parse({ content: "  Bonjour  " }).content, "Bonjour");
  assert.equal(
    reelCommentSchema.safeParse({ content: "x".repeat(501) }).success,
    false,
  );
});
