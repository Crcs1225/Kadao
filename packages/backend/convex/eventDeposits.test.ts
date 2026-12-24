import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

const DAY = 24 * 60 * 60 * 1000;
const today = () => localDate(Date.now());

afterEach(() => vi.useRealTimers());

/** An event inquiry at Bolinao Bay Pavilion (owner `venue`), `days` ahead, accepted with a deposit. */
async function acceptedEvent(t: TestBackend, days = 5, deposit = 500_000) {
  const tourist = await signInAs(t, "tourist");
  const venue = await signInAs(t, "venue");
  const restaurantId = await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Bolinao Bay Pavilion")).first())!._id);
  const eventId = await tourist.mutation(api.restaurantEvents.request, { restaurantId, date: localDate(Date.now() + days * DAY), time: "17:00", guests: 60, occasion: "Debut party", message: "" });
  await venue.mutation(api.restaurantEvents.answer, { eventId, accept: true, reply: "Available. Packages from ₱450 per head.", deposit });
  return { tourist, venue, eventId };
}

const chargeOf = (t: TestBackend, eventId: Id<"restaurantEvents">) =>
  t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).find((c) => c.subject.id === eventId) ?? null);

describe("event deposits (Q24): deposit plus Kadao's fee, held until the event is done", () => {
  it("the place asks a deposit, the customer pays it with Kadao's fee; released once the event is done", async () => {
    const t = await seededBackend();
    const venue0 = await signInAs(t, "venue");
    const tourist0 = await signInAs(t, "tourist");
    const restaurantId = await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Bolinao Bay Pavilion")).first())!._id);
    const bad = await tourist0.mutation(api.restaurantEvents.request, { restaurantId, date: localDate(Date.now() + 9 * DAY), time: "17:00", guests: 30, occasion: "Reunion", message: "" });
    await expect(venue0.mutation(api.restaurantEvents.answer, { eventId: bad, accept: true, reply: "Yes we can host.", deposit: 12.5 })).rejects.toThrow(/invalid_event_deposit/);
    await tourist0.mutation(api.restaurantEvents.cancel, { eventId: bad });

    const { tourist, venue, eventId } = await acceptedEvent(t);
    const ev = (await tourist.query(api.restaurantEvents.mine, { today: today() })).find((e) => e._id === eventId)!;
    expect(ev).toMatchObject({ status: "accepted", deposit: 500_000, depositDue: true, payment: null });
    expect(ev.bookingFee).toBeGreaterThan(0);

    // Its own page and My bookings row: the deposit is the next step; only the customer can open it.
    expect(await tourist.query(api.restaurantEvents.get, { eventId, today: today() })).toMatchObject({ _id: eventId, depositDue: true });
    await expect(venue.query(api.restaurantEvents.get, { eventId, today: today() })).rejects.toThrow();
    const row = (await tourist.query(api.myBookings.list, { type: "event", today: today() })).rows.find((r) => r.key === `e:${eventId}`)!;
    expect(row).toMatchObject({ href: `/dashboard/restaurants/events/${eventId}`, action: "Pay the deposit", amount: 500_000 + ev.bookingFee });

    await tourist.mutation(api.restaurantEvents.payDeposit, { eventId, method: "gcash" });
    expect((await tourist.query(api.myBookings.list, { type: "event", today: today() })).rows.find((r) => r.key === `e:${eventId}`)!.action).toBeNull();
    await expect(tourist.mutation(api.restaurantEvents.payDeposit, { eventId, method: "gcash" })).rejects.toThrow(/already_paid/);
    expect(await chargeOf(t, eventId)).toMatchObject({ status: "held", businessShare: 500_000, kadaoFee: ev.bookingFee });
    // Paid: the customer can no longer cancel alone (no cancellation rules yet).
    await expect(tourist.mutation(api.restaurantEvents.cancel, { eventId })).rejects.toThrow(/event_paid_ask_place/);
    // Not before the event day.
    await expect(venue.mutation(api.restaurantEvents.complete, { eventId })).rejects.toThrow(/too_early_to_complete/);

    vi.useFakeTimers({ now: Date.now() + 5 * DAY, toFake: ["Date"] });
    await venue.mutation(api.restaurantEvents.complete, { eventId });
    expect((await chargeOf(t, eventId))?.status).toBe("released");
    const dash = await venue.query(api.businessDashboard.restaurant, { today: today() });
    expect(dash!.takings.byDay.at(-1)!.amount).toBeGreaterThanOrEqual(500_000);
  });

  it("the place cancels a paid event: the deposit and Kadao's fee go back in full", async () => {
    const t = await seededBackend();
    const { tourist, venue, eventId } = await acceptedEvent(t);
    await tourist.mutation(api.restaurantEvents.payDeposit, { eventId, method: "maya" });
    await expect(venue.mutation(api.restaurantEvents.cancelByPlace, { eventId, reason: "" })).rejects.toThrow(/invalid_cancel_reason/);
    await expect(venue.mutation(api.restaurantEvents.cancelByPlace, { eventId, reason: "x".repeat(301) })).rejects.toThrow(/invalid_cancel_reason/);
    await venue.mutation(api.restaurantEvents.cancelByPlace, { eventId, reason: "The hall flooded; we are very sorry." });
    expect(await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((l) => l.entityId === eventId).map((l) => [l.action, l.detail]))).toContainEqual(["restaurant_event.cancelled_by_place", "The hall flooded; we are very sorry."]);
    const charge = await chargeOf(t, eventId);
    expect(charge).toMatchObject({ status: "refunded", refunded: charge!.charged });
    expect(await tourist.query(api.receipts.get, { kind: "event", transactionId: eventId })).toMatchObject({
      title: "Event deposit receipt", amount: charge!.charged + charge!.creditApplied, reference: charge!.reference,
      lines: expect.arrayContaining([{ label: "Refunded to payment method", value: charge!.charged }]),
    });
    expect(await venue.query(api.receipts.get, { kind: "event", transactionId: eventId })).toBeNull();
    expect((await tourist.query(api.restaurantEvents.mine, { today: today() })).find((e) => e._id === eventId)).toMatchObject({ status: "cancelled", cancelledBy: "restaurant" });
  });

  it("an inquiry nobody answered is closed: both are told, and it counts for the place", async () => {
    const t = await seededBackend();
    const { tourist, eventId: answered } = await acceptedEvent(t);
    const { restaurant } = await tourist.query(api.restaurantEvents.get, { eventId: answered, today: today() });
    const eventId = await tourist.mutation(api.restaurantEvents.request, { restaurantId: restaurant._id, date: localDate(Date.now() + 3 * DAY), time: "17:00", guests: 30, occasion: "Reunion", message: "" });
    // The job leaves an answered one alone.
    await t.mutation(internal.restaurantEvents.closeUnanswered, { eventId: answered });
    await t.mutation(internal.restaurantEvents.closeUnanswered, { eventId });
    expect((await tourist.query(api.restaurantEvents.get, { eventId: answered, today: today() })).status).toBe("accepted");
    expect((await tourist.query(api.restaurantEvents.get, { eventId, today: today() })).status).toBe("expired");
    expect((await tourist.query(api.myBookings.list, { type: "event", today: today() })).rows.find((r) => r.key === `e:${eventId}`)).toMatchObject({ status: "Not answered", phase: "closed" });
    await t.run(async (ctx) => {
      expect((await ctx.db.query("partnerStrikes").collect()).map((s) => [s.type, s.booking])).toEqual([["no_answer", `restaurantEvents:${eventId}`]]);
      expect((await ctx.db.query("auditLog").collect()).filter((l) => l.entityId === eventId).map((l) => l.action)).toEqual(["restaurant_event.not_answered"]);
      expect((await ctx.db.query("notifications").collect()).map((n) => n.title)).toEqual(expect.arrayContaining(["The place did not answer", "Event inquiry closed"]));
    });
  });

  it("the safety net releases a held deposit after the event; no deposit means nothing to pay", async () => {
    const t = await seededBackend();
    const { tourist, eventId } = await acceptedEvent(t, 3);
    await tourist.mutation(api.restaurantEvents.payDeposit, { eventId, method: "card" });
    await t.mutation(internal.restaurantEvents.settleDeposit, { eventId });
    expect((await chargeOf(t, eventId))?.status).toBe("released");

    const free = await acceptedEvent(t, 4, 0);
    expect((await free.tourist.query(api.restaurantEvents.mine, { today: today() })).find((e) => e._id === free.eventId)).toMatchObject({ deposit: 0, depositDue: false });
    await expect(free.tourist.mutation(api.restaurantEvents.payDeposit, { eventId: free.eventId, method: "gcash" })).rejects.toThrow(/deposit_not_due/);
    await free.tourist.mutation(api.restaurantEvents.cancel, { eventId: free.eventId });
  });
});
