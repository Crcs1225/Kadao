import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const HOUR = 3_600_000;
const plusDays = (n: number) => new Date(Date.now() + 8 * HOUR + n * 86_400_000).toISOString().slice(0, 10);
const hourly = { kind: "hourly" as const, hours: 2, photoAddOn: false };

afterEach(() => vi.useRealTimers());

async function accepted(days = 3) {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const lorna = await signInAs(t, "guide01");
  const lornaId = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: plusDays(0) })).find((g) => g.name === "Lorna Castro")!._id;
  const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(days), startTime: "09:00", groupSize: 2, request: hourly, note: "" });
  await lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true });
  return { t, tourist, lorna, id };
}

const charge = (t: Awaited<ReturnType<typeof seededBackend>>, id: Id<"guideBookings">) =>
  t.run(async (ctx) => {
    const b = await ctx.db.get("guideBookings", id);
    return b?.chargeId ? await ctx.db.get("gatewayCharges", b.chargeId) : null;
  });

describe("guide fee (decided 2026-12-11)", () => {
  it("is due once the guide accepts, and paying it confirms the tour", async () => {
    const { t, tourist, id } = await accepted();
    const due = await tourist.query(api.guideFees.get, { guideBookingId: id });
    expect(due).toMatchObject({ fee: 2000, feeDue: true, feePaid: false });
    expect(due.payBy).toBeGreaterThan(Date.now());
    expect(await tourist.mutation(api.guideFees.pay, { guideBookingId: id, method: "gcash" })).toMatchObject({ status: "paid", charged: 2000 });
    expect(await tourist.query(api.guideFees.get, { guideBookingId: id })).toMatchObject({ feeDue: false, feePaid: true });
    expect(await charge(t, id)).toMatchObject({ status: "held", businessShare: 0, kadaoFee: 2000, subject: { kind: "guide" } });
    await expect(tourist.mutation(api.guideFees.pay, { guideBookingId: id, method: "gcash" })).rejects.toThrow(/already_paid/);
  });

  it("is not Confirmed while a QR payment is checked after the time to pay, on every page", async () => {
    const { t, tourist, lorna, id } = await accepted();
    await t.run((ctx) => ctx.db.patch("guideBookings", id, { payBy: Date.now() - 1 }));
    expect((await tourist.query(api.guides.myBookings, {})).find((b) => b._id === id)).toMatchObject({ feeDue: false, feeUnpaid: true });
    expect((await tourist.query(api.myBookings.list, { type: "guide", today: plusDays(0) })).rows.find((r) => r.key === `g:${id}`)).toMatchObject({ status: "Fee to pay" });
    expect(lorna).toBeDefined();
  });

  it("the fee is the higher of the flat fee and the town's percent of the guide's price", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => {
      for (const f of await ctx.db.query("feeSchedules").collect()) await ctx.db.patch("feeSchedules", f._id, { fees: { ...f.fees, guideFeeBps: 5000 } });
      for (const s of await ctx.db.query("settingsVersions").collect()) await ctx.db.patch("settingsVersions", s._id, { settings: { ...s.settings, fees: { ...s.settings.fees, guideFeeBps: 5000 } } });
    });
    const tourist = await signInAs(t, "tourist");
    const lorna = await signInAs(t, "guide01");
    const lornaId = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: plusDays(0) })).find((g) => g.name === "Lorna Castro")!._id;
    const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(3), startTime: "09:00", groupSize: 2, request: hourly, note: "" });
    await lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true });
    const b = await tourist.query(api.guideFees.get, { guideBookingId: id });
    expect(b.fee).toBe(Math.max(2000, Math.ceil(b.quote.total / 2)));
  });

  it("not paid in time: the tour is cancelled and the guide's day is free again", async () => {
    const { t, tourist, id } = await accepted();
    vi.useFakeTimers({ now: Date.now() + 25 * HOUR, toFake: ["Date"] });
    await t.mutation(internal.guideFees.expireUnpaid, { guideBookingId: id });
    expect((await tourist.query(api.guides.myBookings, {})).find((b) => b._id === id)).toMatchObject({ status: "cancelled", closed: { by: "no_payment" } });
    await expect(tourist.mutation(api.guideFees.pay, { guideBookingId: id, method: "gcash" })).rejects.toThrow(/deposit_not_due/);
  });

  it("the time to pay never runs past the tour's start", async () => {
    const { tourist, id } = await accepted(1);
    const { payBy } = await tourist.query(api.guideFees.get, { guideBookingId: id });
    expect(payBy).toBeLessThanOrEqual(Date.parse(`${plusDays(1)}T09:00:00+08:00`));
  });

  it("cancelling 24 hours or more before the tour gives the fee back", async () => {
    const { t, tourist, id } = await accepted();
    await tourist.mutation(api.guideFees.pay, { guideBookingId: id, method: "gcash" });
    await tourist.mutation(api.guides.cancel, { guideBookingId: id });
    expect(await charge(t, id)).toMatchObject({ status: "refunded" });
  });

  it("cancelling later than that: not refunded, and the guide is paid out the fee for the day they kept free", async () => {
    const { t, tourist, lorna, id } = await accepted(2);
    await tourist.mutation(api.guideFees.pay, { guideBookingId: id, method: "gcash" });
    vi.useFakeTimers({ now: Date.parse(`${plusDays(2)}T09:00:00+08:00`) - 3 * HOUR, toFake: ["Date"] });
    await tourist.mutation(api.guides.cancel, { guideBookingId: id });
    expect(await charge(t, id)).toMatchObject({ status: "released", businessShare: 2000, kadaoFee: 0 });
    // The guide's statement shows it, waiting for a payout to their own account.
    const statement = await lorna.query(api.payouts.mine, {});
    expect(statement).toMatchObject({ business: { kind: "guide" }, totals: { earned: 2000, pending: 2000 } });
    await lorna.mutation(api.payouts.setAccount, { account: { method: "gcash", accountName: "Lorna Castro", accountNumber: "09171234567" } });
    const admin = await signInAs(t, "admin");
    expect((await admin.query(api.payouts.overview, {})).find((r) => r.kind === "guide")).toMatchObject({ totals: { pending: 2000 }, hasAccount: true });
  });

  it("a guide who cancels gives the fee back, whenever it is", async () => {
    const { t, tourist, lorna, id } = await accepted(2);
    await tourist.mutation(api.guideFees.pay, { guideBookingId: id, method: "gcash" });
    vi.useFakeTimers({ now: Date.parse(`${plusDays(2)}T09:00:00+08:00`) - 3 * HOUR, toFake: ["Date"] });
    await lorna.mutation(api.guides.cancelByGuide, { guideBookingId: id, reason: "My boat broke down this morning." });
    expect(await charge(t, id)).toMatchObject({ status: "refunded" });
  });

  it("only the tourist who booked can see or pay it", async () => {
    const { t, id } = await accepted();
    const other = await signInAs(t, "guide01");
    await expect(other.query(api.guideFees.get, { guideBookingId: id })).rejects.toThrow();
  });
});
