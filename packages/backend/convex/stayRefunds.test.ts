import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.useRealTimers());

/** A confirmed stay with the deposit paid (held by the gateway). */
async function paidStay(t: TestBackend, from = 3) {
  const tourist = await signInAs(t, "tourist");
  const owner = await signInAs(t, "resort");
  const { resortId, roomId } = await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
    const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
    return { resortId: resort._id, roomId: (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id };
  });
  const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: localDate(Date.now() + from * DAY), checkOut: localDate(Date.now() + (from + 2) * DAY) });
  await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
  return { tourist, owner, stayId };
}

const chargeOf = (t: TestBackend, stayId: string) =>
  t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).find((c) => c.subject.id === stayId)!);

describe("stay deposit refunds (Q22: the guest asks, the admin decides)", () => {
  it("approved: the whole charge goes back, credit returns as credit, the stay is cancelled and the room freed", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId } = await paidStay(t);
    const admin = await signInAs(t, "admin");
    // Only a paid deposit can be refunded.
    await expect(tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Family emergency, we cannot travel." })).rejects.toThrow(/stay_refund_unavailable/);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });

    await expect(tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "short" })).rejects.toThrow(/invalid_refund_reason/);
    const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Family emergency, we cannot travel." });
    await expect(tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Asking again for the same stay." })).rejects.toThrow(/stay_refund_open/);
    expect((await tourist.query(api.resorts.getStay, { resortBookingId: stayId })).refund).toMatchObject({ status: "requested" });

    const queue = await admin.query(api.stayRefunds.queue, { status: "requested" });
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ reason: "Family emergency, we cannot travel.", payment: { status: "held", method: "gcash" } });

    await admin.mutation(api.stayRefunds.approve, { requestId, note: "The place agreed; full refund." });
    const charge = await chargeOf(t, stayId);
    expect(charge).toMatchObject({ status: "refunded", refunded: charge.charged });
    const stay = await tourist.query(api.resorts.getStay, { resortBookingId: stayId });
    expect(stay).toMatchObject({ status: "cancelled", refund: { status: "approved", note: "The place agreed; full refund." } });
    await expect(admin.mutation(api.stayRefunds.reject, { requestId, note: "Too late now." })).rejects.toThrow(/refund_not_open/);
    // The owner cannot complete a cancelled stay; both sides were told.
    vi.useFakeTimers({ now: Date.now() + 7 * DAY, toFake: ["Date"] });
    await expect(owner.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow(/stay_completion_unavailable/);
    const titles = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    expect(titles).toEqual(expect.arrayContaining(["Guest asked for a refund", "Refund approved", "Stay refunded and cancelled"]));
  });

  it("rejected: the deposit stays held for the place and the stay goes ahead; while open, nothing is released", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId } = await paidStay(t, 1);
    const admin = await signInAs(t, "admin");
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "maya" });
    const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Changed our plans, sorry about this." });

    // While the admin has not decided, the place cannot complete the stay and the safety net waits.
    vi.useFakeTimers({ now: Date.now() + 5 * DAY, toFake: ["Date"] });
    await expect(owner.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow(/stay_refund_pending/);
    await t.mutation(internal.resorts.settleStayDeposit, { resortBookingId: stayId });
    expect((await chargeOf(t, stayId)).status).toBe("held");

    await expect(admin.mutation(api.stayRefunds.reject, { requestId, note: "" })).rejects.toThrow(/invalid_reason/);
    await admin.mutation(api.stayRefunds.reject, { requestId, note: "Cancelled the day before check-in; the place's policy keeps the deposit." });
    expect((await tourist.query(api.resorts.getStay, { resortBookingId: stayId })).refund).toMatchObject({ status: "rejected" });
    await owner.mutation(api.resorts.completeStay, { resortBookingId: stayId });
    expect((await chargeOf(t, stayId)).status).toBe("released");
    // Once released, there is nothing left to refund.
    await expect(tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Asking once more after the stay." })).rejects.toThrow(/stay_refund_unavailable/);
  });

  it("partial: part of the deposit goes back, the rest to the place, Kadao keeps its fee; the stay is cancelled", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId } = await paidStay(t);
    const admin = await signInAs(t, "admin");
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "We have to cut the trip short." });
    const before = await chargeOf(t, stayId);
    // Some of the deposit, never none or all of it (that is a full refund).
    for (const amount of [0, before.businessShare, 10.5]) {
      await expect(admin.mutation(api.stayRefunds.approve, { requestId, note: "Half back.", amount })).rejects.toThrow(/invalid_refund_amount/);
    }
    const half = Math.round(before.businessShare / 2);
    await admin.mutation(api.stayRefunds.approve, { requestId, note: "The place keeps half under its policy.", amount: half });
    expect(await chargeOf(t, stayId)).toMatchObject({ status: "released", refunded: half });
    expect(await tourist.query(api.resorts.getStay, { resortBookingId: stayId })).toMatchObject({ status: "cancelled", refund: { status: "approved", amount: half } });
    const dash = await owner.query(api.businessDashboard.resort, { today: localDate(Date.now()) });
    expect(dash!.takings.released).toBeGreaterThanOrEqual(before.businessShare - half);
    const titles = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    expect(titles).toEqual(expect.arrayContaining(["Part of your deposit refunded", "Stay cancelled, part of the deposit kept"]));
  });

  it("only the guest asks and only the admin decides", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId } = await paidStay(t);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const stranger = await signUpTourist(t, "stranger@example.com");
    await expect(stranger.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Give me this money please." })).rejects.toThrow(/stay_not_found/);
    const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Family emergency, we cannot travel." });
    for (const who of [tourist, owner, stranger, await signInAs(t, "restaurant")]) {
      await expect(who.mutation(api.stayRefunds.approve, { requestId, note: "Approving it myself." })).rejects.toThrow();
      await expect(who.query(api.stayRefunds.queue, { status: "requested" })).rejects.toThrow();
    }
    expect((await chargeOf(t, stayId)).status).toBe("held");
  });
});
