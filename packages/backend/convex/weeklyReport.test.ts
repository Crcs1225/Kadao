import { payWeekStart } from "@kadao/core";
import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

const monday = (at = Date.now()) => localDate(payWeekStart(at));

describe("weekly pilot report (P1-18)", () => {
  it("counts the week's trips, driver earnings, complaints and the Gate 1 measures", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    await driver.mutation(api.dispatch.goOnline, {});
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const offer = (await driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) })).offer!;
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
    await t.run(async (ctx) => { await ctx.db.patch("bookings", bookingId, { status: "completed", finishedAt: Date.now() }); });
    await tourist.mutation(api.safety.createReport, { bookingId, category: "rude", text: "Loud music.", photoId: null });

    const admin = await signInAs(t, "admin");
    // 2026-12-08 is a Tuesday: a report starts on a Monday.
    await expect(admin.query(api.weeklyReport.weekly, { weekStart: "2026-12-08" })).rejects.toThrow(/invalid_date/);
    const r = await admin.query(api.weeklyReport.weekly, { weekStart: monday() });
    expect(r.rides).toMatchObject({ booked: 1, completed: 1 });
    expect(r.drivers.active).toBe(1);
    expect(r.drivers.earned).toBeGreaterThan(0);
    expect(r.complaints).toEqual([expect.objectContaining({ category: "rude", count: 1 })]);
    expect(r.gate1.map((g) => g.id)).toEqual(["acceptance", "completion", "rating", "rebook", "complaints", "incidents"]);
    expect(r.gate1.find((g) => g.id === "completion")).toMatchObject({ value: 100, result: "met" });
    expect(r.gate1.find((g) => g.id === "acceptance")).toMatchObject({ value: 100, result: "met" });
    await expect(tourist.query(api.weeklyReport.weekly, { weekStart: monday() })).rejects.toThrow(/forbidden/);
  });

  it("ignores checkouts that were never paid, and counts only complaints an admin confirmed", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const admin = await signInAs(t, "admin");
    const book = (destinationSlug: string) => tourist.mutation(internal.bookings.createRide, { destinationSlug, pickup: "Hotel lobby", pickupAt: null });
    await tourist.mutation(api.bookings.cancel, { bookingId: await book("patar") });
    const report = () => admin.query(api.weeklyReport.weekly, { weekStart: monday() });
    expect((await report()).rides).toMatchObject({ booked: 0, cancelled: 0 });
    expect((await report()).gate1.find((g) => g.id === "completion")).toMatchObject({ value: null, result: "no_data" });

    // A paid booking the tourist cancels is a cancelled trip.
    const paid = await book("falls");
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: paid, method: "gcash" });
    await tourist.mutation(api.bookings.cancel, { bookingId: paid });
    expect((await report()).rides).toMatchObject({ booked: 1, cancelled: 1 });

    const driverId = await t.run(async (ctx) => (await ctx.db.query("drivers").first())!._id);
    const file = async (confirmed: boolean) => {
      const bookingId = await book("patar");
      await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "completed", driverId, finishedAt: Date.now() }));
      await tourist.mutation(api.safety.createReport, { bookingId, category: "rude", text: "", photoId: null });
      const open = (await admin.query(api.adminReports.reports, {})).find((r) => r.status === "open")!;
      await admin.mutation(api.adminReports.resolveReport, { reportId: open._id, confirmed });
    };
    await file(false);
    await file(true);
    expect((await report()).gate1.find((g) => g.id === "complaints")).toMatchObject({ value: 1 });
  });
});
