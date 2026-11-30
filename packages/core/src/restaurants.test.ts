import { describe, expect, it } from "vitest";

import { pesos } from "./money";
import { canCloseOrder, canRecordNoShow, canStartCooking, customerCanCancelOrder, inServiceArea, priceStay, DEFAULT_FULFILLMENT, menuItemOrderable, menuItemProblems, nextOrderPhase, offeredFulfillment, restaurantListable, serviceSettingsProblems } from "./restaurants";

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
    expect(serviceSettingsProblems({ ...base, fulfillment: { dineIn: false, pickup: false, delivery: true }, deliveryFee: pesos(40), activeRiders: 1 })).toEqual(["deliveryArea"]);
    expect(serviceSettingsProblems({ ...base, fulfillment: { dineIn: true, pickup: false, delivery: true }, deliveryArea: "Patar" })).toEqual(["riders"]);
    expect(serviceSettingsProblems({ ...base, deliveryFee: pesos(600) })).toEqual(["deliveryFee"]);
    expect(serviceSettingsProblems({ ...base, acceptsEvents: true, eventCapacity: 1 })).toEqual(["eventCapacity"]);
    expect(serviceSettingsProblems({ ...base, acceptsEvents: true, eventCapacity: 40 })).toEqual([]);
  });
});

describe("order phases", () => {
  it("moves confirmed → preparing → cooking → ready (→ out for delivery), then the restaurant closes it", () => {
    expect(nextOrderPhase("confirmed", "pickup")).toBe("preparing");
    expect(nextOrderPhase("preparing", "dine_in")).toBe("cooking");
    expect(nextOrderPhase("cooking", "dine_in")).toBe("ready");
    expect(nextOrderPhase("ready", "dine_in")).toBeNull();
    expect(nextOrderPhase("ready", "delivery")).toBe("out_for_delivery");
    expect(nextOrderPhase("requested", "pickup")).toBeNull();
  });
  it("lets the customer cancel until cooking; no-show only once the food is cooking", () => {
    expect(customerCanCancelOrder("preparing")).toBe(true);
    expect(customerCanCancelOrder("cooking")).toBe(false);
    expect(canCloseOrder("preparing", "no_show", "pickup")).toBe(false);
    expect(canCloseOrder("cooking", "no_show", "dine_in")).toBe(true);
    expect(canCloseOrder("cooking", "served", "pickup")).toBe(false);
    expect(canCloseOrder("ready", "served", "pickup")).toBe(true);
    // Delivery: only after it went out with a rider.
    expect(canCloseOrder("ready", "served", "delivery")).toBe(false);
    expect(canCloseOrder("cooking", "no_show", "delivery")).toBe(false);
    expect(canCloseOrder("out_for_delivery", "served", "delivery")).toBe(true);
    expect(canCloseOrder("out_for_delivery", "no_show", "delivery")).toBe(true);
  });
  it("prices a stay with the best promo covering it, and checks positions are in the service area", () => {
    const promos = [{ id: "a", name: "Rainy", percent: 10, from: "2026-12-01", through: "2026-12-31" }, { id: "b", name: "Big", percent: 20, from: "2026-12-01", through: "2026-12-03" }];
    expect(priceStay({ nightlyRate: 150000, checkIn: "2026-12-02", checkOut: "2026-12-04", promos })).toEqual({ nightlyRate: 150000, discount: 60000, total: 240000, promoName: "Big" });
    expect(priceStay({ nightlyRate: 150000, checkIn: "2026-12-03", checkOut: "2026-12-06", promos }).promoName).toBe("Rainy");
    expect(inServiceArea(16.39, 119.89)).toBe(true);
    expect(inServiceArea(40.7, -74)).toBe(false);
  });
});

describe("kitchen timing (fair to the customer)", () => {
  const visit = Date.parse("2026-12-01T18:00:00+08:00");
  const H = 60 * 60 * 1000;
  it("lets cooking start only in the last 3 hours before the visit", () => {
    expect(canStartCooking(visit, visit - 4 * H)).toBe(false);
    expect(canStartCooking(visit, visit - 3 * H)).toBe(true);
    expect(canStartCooking(visit, visit + H)).toBe(true);
  });
  it("lets a no-show be recorded only 30 minutes after the visit time", () => {
    expect(canRecordNoShow(visit, visit)).toBe(false);
    expect(canRecordNoShow(visit, visit + 29 * 60 * 1000)).toBe(false);
    expect(canRecordNoShow(visit, visit + 30 * 60 * 1000)).toBe(true);
  });
});
