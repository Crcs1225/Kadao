import { describe, expect, it } from "vitest";

import { pesos } from "./money";
import { DEFAULT_FULFILLMENT, menuItemOrderable, menuItemProblems, offeredFulfillment, restaurantListable, serviceSettingsProblems } from "./restaurants";

const item = { name: "Grilled bangus", description: "Milkfish with garlic rice", category: "Mains", price: pesos(280), serves: 1 };

describe("restaurants", () => {
  it("TC-P2-12-01 lists only approved restaurants", () => {
    expect(restaurantListable({ status: "approved" })).toBe(true);
    expect(restaurantListable({ status: "pending" })).toBe(false);
    expect(restaurantListable({ status: "suspended" })).toBe(false);
  });

  it("TC-P2-12-02 an unavailable item, a paused restaurant or an unapproved one cannot be ordered", () => {
    const open = { status: "approved" as const, acceptsPreorders: true };
    expect(menuItemOrderable(open, { available: true })).toBe(true);
    expect(menuItemOrderable(open, { available: false })).toBe(false);
    expect(menuItemOrderable({ ...open, acceptsPreorders: false }, { available: true })).toBe(false);
    expect(menuItemOrderable({ ...open, status: "pending" }, { available: true })).toBe(false);
  });

  it("checks menu items: name, category, whole-centavo price and portion size", () => {
    expect(menuItemProblems(item)).toEqual([]);
    expect(menuItemProblems({ ...item, name: " " })).toEqual(["name"]);
    expect(menuItemProblems({ ...item, category: "Pizza" })).toEqual(["category"]);
    expect(menuItemProblems({ ...item, price: 0 })).toEqual(["price"]);
    expect(menuItemProblems({ ...item, price: 12.5 })).toEqual(["price"]);
    expect(menuItemProblems({ ...item, price: pesos(25_000) })).toEqual(["price"]);
    expect(menuItemProblems({ ...item, serves: 0 })).toEqual(["serves"]);
    expect(menuItemProblems({ ...item, serves: null })).toEqual([]);
  });
});

describe("restaurant services", () => {
  const base = { acceptsPreorders: true, fulfillment: DEFAULT_FULFILLMENT, deliveryFee: 0, deliveryArea: "", acceptsEvents: false, eventCapacity: 0, eventDetails: "" };
  it("offers dine-in only by default", () => {
    expect(offeredFulfillment(DEFAULT_FULFILLMENT)).toEqual(["dine_in"]);
    expect(serviceSettingsProblems(base)).toEqual([]);
  });
  it("needs at least one way to serve pre-orders, a delivery area for delivery and a capacity for events", () => {
    expect(serviceSettingsProblems({ ...base, fulfillment: { dineIn: false, pickup: false, delivery: false } })).toEqual(["fulfillment"]);
    expect(serviceSettingsProblems({ ...base, fulfillment: { dineIn: false, pickup: false, delivery: true }, deliveryFee: pesos(40) })).toEqual(["deliveryArea"]);
    expect(serviceSettingsProblems({ ...base, deliveryFee: pesos(600) })).toEqual(["deliveryFee"]);
    expect(serviceSettingsProblems({ ...base, acceptsEvents: true, eventCapacity: 1 })).toEqual(["eventCapacity"]);
    expect(serviceSettingsProblems({ ...base, acceptsEvents: true, eventCapacity: 40 })).toEqual([]);
  });
});
