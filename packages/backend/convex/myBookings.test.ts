import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";
import { seedTouristShowcase } from "./seed";

describe("all my bookings in one list", () => {
  it("lists rides, stays, restaurant orders, events and guide tours, current and upcoming first", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(internal.bookings.createRide, { pickup: "Terminal", destinationSlug: "patar", pickupAt: null });
    const all = await tourist.query(api.myBookings.list, { type: "all", today: localDate(Date.now()) });
    const types = new Set(all.rows.map((r) => r.type));
    for (const type of ["ride", "restaurant", "event"]) expect(types.has(type as never)).toBe(true);
    const unpaid = all.rows.find((r) => r.type === "ride" && r.status === "Unpaid")!;
    expect(unpaid).toMatchObject({ action: "Pay the booking fee", phase: "upcoming" });
    expect(unpaid.href).toMatch(/^\/dashboard\/checkout\//);
    // Order: nothing past comes before something upcoming.
    const phases = all.rows.map((r) => r.phase);
    expect(phases.indexOf("past") === -1 || phases.lastIndexOf("upcoming") < phases.indexOf("past")).toBe(true);
    expect(all.counts.needsAction).toBeGreaterThanOrEqual(1);

    const onlyFood = await tourist.query(api.myBookings.list, { type: "restaurant", today: localDate(Date.now()) });
    expect(onlyFood.rows.every((r) => r.type === "restaurant")).toBe(true);
    expect(onlyFood.rows[0]).toMatchObject({ title: "Kubo sa Dagat", status: "Done" });

    const other = await signInAs(t, "driver01");
    await expect(other.query(api.myBookings.list, { type: "all", today: localDate(Date.now()) })).rejects.toThrow();
  });

  it("the demo showcase gives the tourist one booking of each kind, wallet history, favorites and a full profile", async () => {
    const t = await seededBackend();
    await t.run((ctx) => seedTouristShowcase(ctx));
    expect(await t.run((ctx) => seedTouristShowcase(ctx))).toEqual({ added: false });
    const tourist = await signInAs(t, "tourist");
    const all = await tourist.query(api.myBookings.list, { type: "all", today: localDate(Date.now()) });
    expect(new Set(all.rows.map((r) => r.type))).toEqual(new Set(["stay", "restaurant", "event", "guide"]));
    expect(all.rows.find((r) => r.type === "restaurant" && r.status === "Cooking")).toMatchObject({ phase: "active" });
    expect(all.rows.some((r) => r.type === "stay" && r.action === "Pay the deposit")).toBe(true);
    expect((await tourist.query(api.refunds.mine, {})).history[0]).toMatchObject({ label: "Promo credit", amount: 5000 });
    expect((await tourist.query(api.favorites.list, {})).items).toHaveLength(4);
    expect(await tourist.query(api.me.details, {})).toMatchObject({ emergencyContact: { name: "Ana Reyes" } });
  });
});
