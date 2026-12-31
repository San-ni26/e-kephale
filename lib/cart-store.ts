"use client";

import { useSyncExternalStore } from "react";

/**
 * Panier local (localStorage), partagé par la page produit, le panier et le
 * badge de la barre de navigation. Une commande concerne une seule boutique.
 */
export interface CartItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  businessId: string;
  businessName: string;
}

export const CART_STORAGE_KEY = "ekephale_cart_v1";
const MAX_QUANTITY = 99;
const EMPTY: CartItem[] = [];

let items: CartItem[] | null = null;
let storageBound = false;
const listeners = new Set<() => void>();

function sanitize(input: unknown): CartItem[] {
  if (!Array.isArray(input)) return [];
  const result: CartItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (
      typeof item.productId !== "string" ||
      typeof item.name !== "string" ||
      typeof item.businessId !== "string" ||
      typeof item.businessName !== "string" ||
      typeof item.price !== "number" ||
      typeof item.quantity !== "number"
    ) {
      continue;
    }
    const quantity = Math.min(MAX_QUANTITY, Math.max(1, Math.floor(item.quantity)));
    const price = Math.max(0, Math.round(item.price));
    result.push({
      productId: item.productId,
      name: item.name,
      price,
      quantity,
      businessId: item.businessId,
      businessName: item.businessName,
    });
  }
  return result;
}

function persist() {
  if (typeof window === "undefined") return;
  try {
    if (items && items.length > 0) {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } else {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    }
  } catch {
    // Stockage indisponible (navigation privée) : le panier reste en mémoire.
  }
}

function load(): CartItem[] {
  if (typeof window === "undefined") return EMPTY;
  if (items !== null) return items;
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    items = raw ? sanitize(JSON.parse(raw)) : [];
  } catch {
    items = [];
  }
  return items;
}

function emit() {
  persist();
  for (const listener of listeners) listener();
}

function handleStorage(event: StorageEvent) {
  if (event.key !== CART_STORAGE_KEY && event.key !== null) return;
  try {
    items = event.newValue ? sanitize(JSON.parse(event.newValue)) : [];
  } catch {
    items = [];
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!storageBound && typeof window !== "undefined") {
    storageBound = true;
    window.addEventListener("storage", handleStorage);
  }
  load();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CartItem[] {
  return load();
}

function getServerSnapshot(): CartItem[] {
  return EMPTY;
}

/** Hook React : état courant du panier (re-rendu à chaque modification). */
export function useCart(): CartItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function addToCart(
  product: {
    productId: string;
    name: string;
    price: number;
    businessId: string;
    businessName: string;
  },
  quantity = 1,
): { replaced: boolean } {
  const current = load();
  const qty = Math.min(MAX_QUANTITY, Math.max(1, Math.floor(quantity)));
  const otherBusiness =
    current.length > 0 &&
    current.some((item) => item.businessId !== product.businessId);

  if (otherBusiness) {
    items = [{ ...product, quantity: qty }];
    emit();
    return { replaced: true };
  }

  const existing = current.find((item) => item.productId === product.productId);
  if (existing) {
    items = current.map((item) =>
      item.productId === product.productId
        ? {
            ...item,
            name: product.name,
            price: product.price,
            quantity: Math.min(MAX_QUANTITY, item.quantity + qty),
          }
        : item,
    );
  } else {
    items = [...current, { ...product, quantity: qty }];
  }
  emit();
  return { replaced: false };
}

export function setCartQuantity(productId: string, quantity: number): void {
  const current = load();
  const qty = Math.floor(quantity);
  if (qty <= 0) {
    items = current.filter((item) => item.productId !== productId);
  } else {
    items = current.map((item) =>
      item.productId === productId
        ? { ...item, quantity: Math.min(MAX_QUANTITY, qty) }
        : item,
    );
  }
  emit();
}

export function removeFromCart(productId: string): void {
  items = load().filter((item) => item.productId !== productId);
  emit();
}

export function clearCart(): void {
  items = [];
  emit();
}

export function cartCount(cart: CartItem[]): number {
  return cart.reduce((total, item) => total + item.quantity, 0);
}

export function cartSubtotal(cart: CartItem[]): number {
  return cart.reduce((total, item) => total + item.price * item.quantity, 0);
}
