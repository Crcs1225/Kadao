import { describe, expect, it } from "vitest";

import { cartConflicts, cartCount, cartQty, MAX_DISH_QTY, parseCart, setCartLine } from "./cart";

const kubo = { _id: "r1", name: "Kubo" };
const grill = { _id: "r2", name: "Grill" };

describe("food cart", () => {
  it("adds, changes and removes dishes; the last one empties it", () => {
    let cart = setCartLine(setCartLine(null, kubo, "a", 2), kubo, "b", 1);
    expect([cartCount(cart), cartQty(cart, "r1", "a"), cartQty(cart, "r2", "a")]).toEqual([3, 2, 0]);
    cart = setCartLine(cart, kubo, "a", 0);
    expect(cartCount(cart)).toBe(1);
    expect(setCartLine(cart, kubo, "b", -1)).toBeNull();
    expect(cartQty(setCartLine(null, kubo, "a", 999), "r1", "a")).toBe(MAX_DISH_QTY);
  });

  it("holds one restaurant: a dish from another starts a new cart", () => {
    const cart = setCartLine(null, kubo, "a", 2);
    expect([cartConflicts(cart, "r1"), cartConflicts(cart, "r2"), cartConflicts(null, "r2")]).toEqual([false, true, false]);
    const next = setCartLine(cart, grill, "z", 1);
    expect([cartQty(next, "r1", "a"), cartQty(next, "r2", "z")]).toEqual([0, 1]);
  });

  it("comes back from the device as it was, and a broken one is ignored", () => {
    const cart = setCartLine(null, kubo, "a", 2);
    expect(parseCart(JSON.stringify(cart))).toEqual(cart);
    for (const raw of [null, "{oops", '{"restaurantId":"r1"}', '{"restaurantId":"r1","restaurantName":"Kubo","lines":{"b":-1,"c":"x"}}']) expect(parseCart(raw)).toBeNull();
  });
});
