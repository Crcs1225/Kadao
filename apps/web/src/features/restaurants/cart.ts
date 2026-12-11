"use client";

import { cartConflicts, cartCount, cartQty, parseCart, setCartLine, type Cart } from "@kadao/core";
import { useSyncExternalStore } from "react";

/**
 * Keeps the food cart in this browser, so it survives signing in (public menu → dashboard) and follows other tabs.
 * Its rules are in packages/core cart.ts, shared with the phone app.
 */
const KEY = "kadao.restaurantCart.v1";
const listeners = new Set<() => void>();
let cached: { raw: string | null; cart: Cart | null } = { raw: null, cart: null };

function read(): Cart | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cached.cart;
  }
  if (raw !== cached.raw) cached = { raw, cart: parseCart(raw) };
  return cached.cart;
}

function write(cart: Cart | null) {
  const raw = cart ? JSON.stringify(cart) : null;
  try {
    if (raw) window.localStorage.setItem(KEY, raw);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked (private window): keep the cart in memory for this page.
  }
  cached = { raw, cart };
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
    qty: (restaurantId: string, itemId: string) => cartQty(cart, restaurantId, itemId),
    /** Set a dish's quantity. Starting a cart at another restaurant replaces the old cart (the caller confirms first). */
    set: (restaurant: { _id: string; name: string }, itemId: string, qty: number) => write(setCartLine(cart, restaurant, itemId, qty)),
    /** True when adding from this restaurant would replace another restaurant's cart. */
    conflicts: (restaurantId: string) => cartConflicts(cart, restaurantId),
    clear: () => write(null),
    count: cartCount(cart),
  };
}
