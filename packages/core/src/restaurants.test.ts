import { describe, expect, it } from "vitest";

import { pesos } from "./money";
import { menuItemOrderable, menuItemProblems, restaurantListable } from "./restaurants";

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
