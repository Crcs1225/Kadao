import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

/**
 * The food cart: one restaurant at a time, kept on this phone (the same rules as the website's cart). Only ids
 * and quantities are kept; names and prices always come from the live menu, and the server prices the order again.
 */
export type Cart = { restaurantId: string; restaurantName: string; lines: Record<string, number> };

const KEY = 'kadao.restaurantCart.v1';
const MAX_QTY = 20;
const listeners = new Set<() => void>();
let current: Cart | null = null;
let touched = false;

const emit = () => listeners.forEach((l) => l());

export function parseCart(raw: string | null): Cart | null {
  try {
    const c = raw ? (JSON.parse(raw) as Cart) : null;
    if (!c || typeof c.restaurantId !== 'string' || typeof c.restaurantName !== 'string' || !c.lines || typeof c.lines !== 'object') return null;
    return withLines(c, Object.fromEntries(Object.entries(c.lines).filter(([, n]) => Number.isInteger(n) && n > 0)));
  } catch {
    return null;
  }
}

const withLines = (cart: Cart, lines: Cart['lines']): Cart | null => (Object.keys(lines).length ? { ...cart, lines } : null);

/** The cart after setting one dish. A dish from another restaurant starts a new cart (the screen asks first). */
export function setLine(cart: Cart | null, restaurant: { _id: string; name: string }, itemId: string, qty: number): Cart | null {
  const base = cart?.restaurantId === restaurant._id ? cart : { restaurantId: restaurant._id, restaurantName: restaurant.name, lines: {} };
  const n = Math.max(0, Math.min(MAX_QTY, Math.floor(qty)));
  const { [itemId]: _old, ...others } = base.lines;
  return withLines(base, n > 0 ? { ...base.lines, [itemId]: n } : others);
}

// Read once at start, unless the person was faster.
void (async () => {
  const saved = parseCart(await SecureStore.getItemAsync(KEY).catch(() => null));
  if (saved && !touched) {
    current = saved;
    emit();
  }
})().catch(() => undefined);

function write(cart: Cart | null) {
  touched = true;
  current = cart;
  emit();
  // If the phone cannot save it, the cart still lasts until the app closes.
  void (async () => { await (cart ? SecureStore.setItemAsync(KEY, JSON.stringify(cart)) : SecureStore.deleteItemAsync(KEY)); })().catch(() => undefined);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useCart() {
  const cart = useSyncExternalStore(subscribe, () => current, () => null);
  return {
    cart,
    count: cart ? Object.values(cart.lines).reduce((a, b) => a + b, 0) : 0,
    qty: (restaurantId: string, itemId: string) => (cart?.restaurantId === restaurantId ? cart.lines[itemId] ?? 0 : 0),
    /** Adding from this restaurant would replace another restaurant's cart. */
    conflicts: (restaurantId: string) => cart !== null && cart.restaurantId !== restaurantId,
    set: (restaurant: { _id: string; name: string }, itemId: string, qty: number) => write(setLine(current, restaurant, itemId, qty)),
    clear: () => write(null),
  };
}
