"use client";

import { useSyncExternalStore } from "react";

/**
 * The customer's restaurant cart: one restaurant at a time, kept in this browser so it survives
 * signing in (public menu → dashboard). Only ids and quantities are stored; names and prices are
 * always read from the live menu, and the server prices the order again when it is created.
 */

export type Cart = { restaurantId: string; restaurantName: string; lines: Record<string, number> };

const KEY = "kadao.restaurantCart.v1";
const MAX_QTY = 50;
const listeners = new Set<() => void>();
let cached: { raw: string | null; cart: Cart | null } = { raw: null, cart: null };

function read(): Cart | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cached.cart;
  }
  if (raw === cached.raw) return cached.cart;
  let cart: Cart | null = null;
  try {
    const parsed = raw ? (JSON.parse(raw) as Cart) : null;
    if (parsed && typeof parsed.restaurantId === "string" && parsed.lines && typeof parsed.lines === "object") cart = parsed;
  } catch {
    cart = null;
  }
  cached = { raw, cart };
  return cart;
}

function write(cart: Cart | null) {
  const clean = cart && Object.values(cart.lines).some((n) => n > 0) ? cart : null;
  const raw = clean ? JSON.stringify(clean) : null;
  try {
    if (raw) window.localStorage.setItem(KEY, raw);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked (private window): keep the cart in memory for this page.
  }
  cached = { raw, cart: clean };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) listener(); };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCart() {
  const cart = useSyncExternalStore(subscribe, read, () => null);
  return {
    cart,
    /** Quantity of a dish in the cart, if the cart is for this restaurant. */
    qty: (restaurantId: string, itemId: string) => (cart?.restaurantId === restaurantId ? cart.lines[itemId] ?? 0 : 0),
    /** Set a dish's quantity. Starting a cart at another restaurant replaces the old cart (the caller confirms first). */
    set(restaurant: { _id: string; name: string }, itemId: string, qty: number) {
      const n = Math.max(0, Math.min(MAX_QTY, Math.floor(qty)));
      const base = cart?.restaurantId === restaurant._id ? cart : { restaurantId: restaurant._id, restaurantName: restaurant.name, lines: {} };
      write({ ...base, lines: { ...base.lines, [itemId]: n } });
    },
    /** True when adding from this restaurant would replace another restaurant's cart. */
    conflicts: (restaurantId: string) => !!cart && cart.restaurantId !== restaurantId,
    clear: () => write(null),
    count: cart ? Object.values(cart.lines).reduce((a, b) => a + b, 0) : 0,
  };
}
