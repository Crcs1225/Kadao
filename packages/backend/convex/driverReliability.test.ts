import { pesos } from "@kadao/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

/**
 * P1-10 follow-ups (decided 2026-12-01): a tourist can give up on a late driver, a driver who stops
 * answering offers is checked out, and a no-show on the way there cancels the paid way back.
 */

const TERMINAL = "BLN-T1";
const MIN = 60_000;
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
type Client = Awaited<ReturnType<typeof signInAs>>;
const home = (c: Client) => c.query(api.dispatch.driverHome, { onDate: today() });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function onDuty(t: TestBackend, ...names: string[]) {
  const out: Client[] = [];
  for (const n of names) {
    const c = await signInAs(t, n);
    await c.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    out.push(c);
  }
  return out;
}

async function bookAndPay(tourist: Client, returnAt?: number) {
  const id = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null, ...(returnAt ? { returnAt } : {}) });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" });
  return id;
}

async function accept(driver: Client) {
  await driver.mutation(api.dispatch.respond, { offerId: (await home(driver)).offer!.offerId, accept: true });
}

const titlesFor = (t: TestBackend, username: string) => t.run(async (ctx) => {
  const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!;
  return (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).collect()).map((n) => n.title);
});

const rideLine = (t: TestBackend) => t.run(async (ctx) => {
  const q = await ctx.db.query("queues").filter((x) => x.eq(x.field("rotation"), "ride")).unique();
  return await Promise.all(q!.line.map(async (id) => (await ctx.db.get("profiles", (await ctx.db.get("drivers", id))!.profileId))!.username));
});

describe("the assigned driver does not arrive", () => {
  it("after 15 + 10 minutes the tourist finds another driver; the first driver's trip is cancelled and counted", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const [d1, d2] = await onDuty(t, "driver01", "driver02");
    const bookingId = await bookAndPay(tourist);
    await accept(d1!);
    const { driverLateAt } = await tourist.query(api.bookings.get, { bookingId });
    expect(driverLateAt! - Date.now()).toBeGreaterThan(25 * MIN - 1000);
    expect(driverLateAt! - Date.now()).toBeLessThan(25 * MIN + 1000);

    await expect(tourist.mutation(api.bookings.giveUpOnDriver, { bookingId, action: "rebook" })).rejects.toThrow(/driver_not_late_yet/);
    vi.setSystemTime(driverLateAt!);
    await tourist.mutation(api.bookings.giveUpOnDriver, { bookingId, action: "rebook" });

    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "offering", driver: null, driverLateAt: null });
    expect((await home(d2!)).offer?.bookingId).toBe(bookingId);
    expect((await home(d1!)).trip).toBeNull();
    expect(await titlesFor(t, "driver01")).toContain("Trip cancelled");
    const events = await t.run((ctx) => ctx.db.query("tripEvents").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).collect());
    expect(events.map((e) => e.type)).toEqual(["driver_late"]);
    // The fee stays paid for the new driver: nothing comes back yet.
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
  });

  it("or cancels: the fee goes back to the method (or credit if asked) and the driver can check in again", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const [d1] = await onDuty(t, "driver01");
    const bookingId = await bookAndPay(tourist);
    await accept(d1!);
    vi.setSystemTime((await tourist.query(api.bookings.get, { bookingId })).driverLateAt!);
    expect(await tourist.mutation(api.bookings.giveUpOnDriver, { bookingId, action: "cancel", refundTo: "credit" })).toMatchObject({ credited: pesos(10), toMethod: 0 });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("cancelled");
    await d1!.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    expect(await rideLine(t)).toEqual(["driver01"]);
  });

  it("a scheduled pickup counts from its pickup time, and a trip under way cannot be given up", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const [d1] = await onDuty(t, "driver01");
    const pickupAt = Date.now() + 60 * MIN;
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    vi.advanceTimersByTime(60 * MIN);
    await t.finishInProgressScheduledFunctions();
    await accept(d1!);
    // Assigned at the pickup time (give or take the time the calls take): 25 minutes from then.
    expect((await tourist.query(api.bookings.get, { bookingId })).driverLateAt! - pickupAt).toBeGreaterThanOrEqual(25 * MIN);
    expect((await tourist.query(api.bookings.get, { bookingId })).driverLateAt! - pickupAt).toBeLessThan(25 * MIN + 1000);

    const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
    await d1!.mutation(api.dispatch.startTrip, { bookingId, tripCode, clientEventId: "late-start" });
    vi.advanceTimersByTime(60 * MIN);
    await expect(tourist.mutation(api.bookings.giveUpOnDriver, { bookingId, action: "cancel" })).rejects.toThrow(/cannot_cancel/);
  });
});

describe("a driver who stops answering offers", () => {
  it("is checked out after 3 unanswered offers in a row and told so", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await onDuty(t, "driver01");
    const expire = async () => {
      vi.advanceTimersByTime(31_000);
      await t.finishInProgressScheduledFunctions();
    };
    await bookAndPay(tourist);
    await expire(); // round 1
    await expire(); // round 2: the ride is cancelled, driver01 is still in line
    expect(await rideLine(t)).toEqual(["driver01"]);
    const second = await bookAndPay(tourist);
    await expire(); // third offer in a row with no answer

    expect(await rideLine(t)).toEqual([]);
    expect(await titlesFor(t, "driver01")).toContain("You were checked out");
    // The ride waits for the next driver instead of being cancelled.
    expect((await tourist.query(api.bookings.get, { bookingId: second })).status).toBe("offering");
  });

  it("any answer starts the count again", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const [d1, d2] = await onDuty(t, "driver01", "driver02");
    const missed = () => t.run(async (ctx) => (await ctx.db.query("drivers").collect()).find((d) => d.plate && d.missedOffers)?.missedOffers ?? 0);
    await bookAndPay(tourist);
    vi.advanceTimersByTime(31_000);
    await t.finishInProgressScheduledFunctions();
    expect(await missed()).toBe(1);
    // driver02 got it next and declines; driver01 is offered again and declines this time.
    await d2!.mutation(api.dispatch.respond, { offerId: (await home(d2!)).offer!.offerId, accept: false });
    await d1!.mutation(api.dispatch.respond, { offerId: (await home(d1!)).offer!.offerId, accept: false });
    expect(await missed()).toBe(0);
  });
});

describe("a no-show on the way there", () => {
  it("cancels the paid way back and returns its fee to the method", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const [d1] = await onDuty(t, "driver01");
    const bookingId = await bookAndPay(tourist, Date.now() + 3 * 60 * MIN);
    const paid = await tourist.query(api.bookings.get, { bookingId });
    await accept(d1!);
    vi.advanceTimersByTime(16 * MIN);
    await d1!.mutation(api.dispatch.markNoShow, { bookingId, lat: 16.39, lng: 119.89 });

    const after = await tourist.query(api.bookings.get, { bookingId });
    expect([after.status, after.returnLeg!.status]).toEqual(["no_show", "cancelled"]);
    // Only the way back is refunded (to GCash): the driver came for the way there.
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
    const back = await t.run((ctx) => ctx.db.query("payments").withIndex("by_bookingId", (q) => q.eq("bookingId", paid.returnLeg!._id)).first());
    expect(back?.refund).toMatchObject({ toMethod: paid.returnLeg!.quote.bookingFee, toCredit: 0 });
  });
});

export type { Id };
