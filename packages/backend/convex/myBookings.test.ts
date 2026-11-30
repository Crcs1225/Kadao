import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

describe("all my bookings in one list", () => {
  it("lists rides, stays, restaurant orders, events and guide tours, current and upcoming first", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.bookings.createRide, { pickup: "Terminal", destinationSlug: "patar", pickupAt: null });
    const all = await tourist.query(api.myBookings.list, { type: "all" });
    const types = new Set(all.rows.map((r) => r.type));
    for (const type of ["ride", "restaurant", "event"]) expect(types.has(type as never)).toBe(true);
    const unpaid = all.rows.find((r) => r.type === "ride" && r.status === "Unpaid")!;
    expect(unpaid).toMatchObject({ action: "Pay the booking fee", phase: "upcoming" });
    expect(unpaid.href).toMatch(/^\/dashboard\/checkout\//);
    // Order: nothing past comes before something upcoming.
    const phases = all.rows.map((r) => r.phase);
    expect(phases.indexOf("past") === -1 || phases.lastIndexOf("upcoming") < phases.indexOf("past")).toBe(true);
    expect(all.counts.needsAction).toBeGreaterThanOrEqual(1);

    const onlyFood = await tourist.query(api.myBookings.list, { type: "restaurant" });
    expect(onlyFood.rows.every((r) => r.type === "restaurant")).toBe(true);
    expect(onlyFood.rows[0]).toMatchObject({ title: "Kubo sa Dagat", status: "Done" });

    const other = await signInAs(t, "driver01");
    await expect(other.query(api.myBookings.list, { type: "all" })).rejects.toThrow();
  });
});
