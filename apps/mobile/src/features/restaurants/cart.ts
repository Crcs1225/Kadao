import { cartConflicts, cartCount, cartQty, parseCart, setCartLine, type Cart } from '@kadao/core';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

/** Keeps the food cart on this phone. Its rules are in packages/core cart.ts, shared with the website. */
const KEY = 'kadao.restaurantCart.v1';
const listeners = new Set<() => void>();
let current: Cart | null = null;
let touched = false;

const emit = () => listeners.forEach((l) => l());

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
    count: cartCount(cart),
    qty: (restaurantId: string, itemId: string) => cartQty(cart, restaurantId, itemId),
    /** Adding from this restaurant would replace another restaurant's cart. */
    conflicts: (restaurantId: string) => cartConflicts(cart, restaurantId),
    set: (restaurant: { _id: string; name: string }, itemId: string, qty: number) => write(setCartLine(current, restaurant, itemId, qty)),
    clear: () => write(null),
  };
}
