import { describe, expect, it, vi } from 'vitest';

import { parseCart, setLine } from './cart';

vi.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => undefined, deleteItemAsync: async () => undefined }));

const kubo = { _id: 'r1', name: 'Kubo' };
const grill = { _id: 'r2', name: 'Grill' };

describe('food cart', () => {
  it('adds, changes and removes dishes; the last one empties the cart', () => {
    let cart = setLine(null, kubo, 'a', 2);
    cart = setLine(cart, kubo, 'b', 1);
    expect(cart).toEqual({ restaurantId: 'r1', restaurantName: 'Kubo', lines: { a: 2, b: 1 } });
    cart = setLine(cart, kubo, 'a', 0);
    expect(cart?.lines).toEqual({ b: 1 });
    expect(setLine(cart, kubo, 'b', 0)).toBeNull();
    expect(setLine(null, kubo, 'a', 999)?.lines.a).toBe(20);
  });

  it('holds one restaurant: a dish from another starts a new cart', () => {
    expect(setLine(setLine(null, kubo, 'a', 2), grill, 'z', 1)).toEqual({ restaurantId: 'r2', restaurantName: 'Grill', lines: { z: 1 } });
  });

  it('ignores a broken saved cart', () => {
    expect(parseCart('{oops')).toBeNull();
    expect(parseCart('{"restaurantId":"r1"}')).toBeNull();
    expect(parseCart('{"restaurantId":"r1","restaurantName":"Kubo","lines":{"a":2,"b":-1,"c":"x"}}')?.lines).toEqual({ a: 2 });
  });
});
