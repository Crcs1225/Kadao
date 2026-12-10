import { driverFeeShareOf, formatPeso, isDueForPayout, nextPayday, payWeekStart, splitPayouts } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { ACCOUNT_CHANGE_HOLD_MS, ACCOUNT_LABEL, accountHoldUntil, cleanPayoutAccount } from "./lib/payoutAccount";

/**
 * What Kadao owes each driver, on completed and no-show trips: for a private charter paid online, the
 * fare less Kadao's commission plus their part of the booking fee; for an older cash-fare trip, only
 * their part of the fee (driverFeeShareOf). A booked ride the tourist cancelled late pays the driver
 * their part of the fare (bookings.lateCancel).
 *
 * P1-16 (Q14 decided 2026-12-09): drivers are paid weekly. A pay week runs Monday to Sunday (Manila);
 * on the Monday after it the admin sends the week's pay to the driver's own GCash, Maya or bank
 * account (or cash) and records it with its reference. Trips of the week still running wait for the
 * next payday, and a settled trip can never be paid again (feeShareSettlementId).
 */

const EARNED = ["completed", "no_show", "cancelled"] as const;
const MAX_TRIPS = 1000;
const METHOD_LABEL = { cash: "cash", gcash: "GCash", maya: "Maya", bank: "bank transfer" } as const;
const accountInput = { method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() };

/** What Kadao owes the driver for one trip: done or no-show, or their part of a late cancellation. */
export const owedForTrip = (b: Doc<"bookings">) =>
  b.status === "cancelled" ? b.lateCancel?.driverFee ?? 0 : driverFeeShareOf(b.quote);

/** When the pay was earned: the late cancellation, the end of the trip, or (older trips) its pickup. */
export const earnedAt = (b: Doc<"bookings">) => b.lateCancel?.at ?? b.finishedAt ?? b.pickupAt ?? b.assignedAt ?? b._creationTime;

/** A tenant-local date from the client stands for "now" in queries (they cannot read the clock). */
const middayOf = (onDate: string) => {
  const at = Date.parse(`${onDate}T12:00:00+08:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate) || Number.isNaN(at)) throw new ConvexError({ code: "invalid_date" });
  return at;
};

/** Every trip with pay for the driver, newest first. */
async function earningTrips(ctx: QueryCtx, driverId: Id<"drivers">) {
  const trips: Doc<"bookings">[] = [];
  for (const status of EARNED) {
    const rows = await ctx.db.query("bookings").withIndex("by_driverId_and_status", (q) => q.eq("driverId", driverId).eq("status", status)).order("desc").take(MAX_TRIPS);
    trips.push(...rows.filter((b) => owedForTrip(b) > 0));
  }
  return trips.sort((a, b) => earnedAt(b) - earnedAt(a));
}

const splitOf = (trips: Doc<"bookings">[], now: number) =>
  splitPayouts(trips.map((b) => ({ at: earnedAt(b), amount: owedForTrip(b), settled: b.feeShareSettlementId !== undefined })), now);

/** Unsettled trips from finished pay weeks: what is paid now. */
async function dueTrips(ctx: QueryCtx, driverId: Id<"drivers">, now: number) {
  const trips = (await earningTrips(ctx, driverId)).filter((b) => b.feeShareSettlementId === undefined && isDueForPayout(earnedAt(b), now));
  return { trips, due: trips.reduce((sum, b) => sum + owedForTrip(b), 0) };
}

const masked = (a: NonNullable<Doc<"drivers">["payoutAccount"]>) => ({ method: a.method, accountName: a.accountName, accountNumber: `••••${a.accountNumber.slice(-4)}` });

/** Every driver with pay due, coming or paid: the admin's payday list. */
export const payday = query({
  args: { onDate: v.string() },
  handler: async (ctx, { onDate }) => {
    const me = await requirePermission(ctx, "payout:manage");
    const now = middayOf(onDate);
    const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).take(300);
    const rows = [];
    for (const d of drivers) {
      const split = splitOf(await earningTrips(ctx, d._id), now);
      if (split.due + split.upcoming + split.settled === 0) continue;
      const last = await ctx.db.query("driverSettlements").withIndex("by_driverId", (q) => q.eq("driverId", d._id)).order("desc").first();
      const profile = await ctx.db.get("profiles", d.profileId);
      rows.push({
        driverId: d._id, name: profile?.name ?? "Driver", plate: d.plate, licenseNo: d.licenseNo ?? "", status: d.status,
        due: split.due, dueTrips: split.dueTrips, upcoming: split.upcoming, upcomingTrips: split.upcomingTrips, settled: split.settled,
        // The admin sends the money, so they see the full account.
        account: d.payoutAccount ?? null,
        accountOnHoldUntil: accountHoldUntil(d.payoutAccountChangedAt, now),
        last: last ? { at: last._creationTime, amount: last.amount, reference: last.reference, method: last.method } : null,
      });
    }
    const totals = rows.reduce((t, r) => ({ due: t.due + r.due, upcoming: t.upcoming + r.upcoming, settled: t.settled + r.settled }), { due: 0, upcoming: 0, settled: 0 });
    return {
      payWeekStart: payWeekStart(now), nextPayday: nextPayday(now),
      // Reconciliation (P1-16 AC3): everything earned = paid + due + coming.
      totals: { ...totals, earned: totals.due + totals.upcoming + totals.settled },
      drivers: rows.sort((a, b) => b.due - a.due || b.upcoming - a.upcoming),
    };
  },
});

/** Previous web release (before weekly pay periods): every unsettled trip counts as owed. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "payout:manage");
    const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).take(300);
    const rows = [];
    for (const d of drivers) {
      const trips = await earningTrips(ctx, d._id);
      const open = trips.filter((b) => b.feeShareSettlementId === undefined);
      const settled = trips.filter((b) => b.feeShareSettlementId !== undefined).reduce((sum, b) => sum + owedForTrip(b), 0);
      const owed = open.reduce((sum, b) => sum + owedForTrip(b), 0);
      if (owed === 0 && settled === 0) continue;
      const last = await ctx.db.query("driverSettlements").withIndex("by_driverId", (q) => q.eq("driverId", d._id)).order("desc").first();
      const profile = await ctx.db.get("profiles", d.profileId);
      rows.push({
        driverId: d._id, name: profile?.name ?? "Driver", plate: d.plate, licenseNo: d.licenseNo ?? "", status: d.status, owed, trips: open.length, settled,
        last: last ? { at: last._creationTime, amount: last.amount, reference: last.reference, method: last.method } : null,
      });
    }
    return rows.sort((a, b) => b.owed - a.owed);
  },
});

/**
 * Record that the driver was paid for every finished pay week. The amount must match what is due, so
 * nothing is paid twice; GCash, Maya or bank payments go to the driver's own account, which must not
 * be on hold after a recent change.
 */
export const record = mutation({
  args: {
    driverId: v.id("drivers"),
    amount: v.number(),
    method: v.union(v.literal("cash"), v.literal("gcash"), v.literal("maya"), v.literal("bank")),
    reference: v.string(),
    note: v.optional(v.string()),
  },
  returns: v.id("driverSettlements"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "payout:manage");
    const driver = await ctx.db.get("drivers", args.driverId);
    if (!driver || driver.tenantId !== me.tenantId) throw new ConvexError({ code: "driver_not_found" });
    if (driver.profileId === me._id) throw new ConvexError({ code: "own_payment" });
    const reference = args.reference.trim();
    const note = args.note?.trim();
    if (reference.length < 3 || reference.length > 80 || (note && note.length > 300)) throw new ConvexError({ code: "invalid_reference" });
    const now = Date.now();
    const account = driver.payoutAccount;
    if (args.method !== "cash") {
      if (!account || account.method !== args.method) throw new ConvexError({ code: "no_payout_account" });
      const holdUntil = accountHoldUntil(driver.payoutAccountChangedAt, now);
      if (holdUntil !== null) throw new ConvexError({ code: "payout_account_on_hold", until: holdUntil });
    }
    const { due, trips } = await dueTrips(ctx, driver._id, now);
    if (due <= 0) throw new ConvexError({ code: "nothing_to_settle" });
    // The amount shown to the admin must still be what is due: a week closing meanwhile changes it.
    if (args.amount !== due) throw new ConvexError({ code: "settlement_amount_changed", owed: due });
    const through = payWeekStart(now);
    const id = await ctx.db.insert("driverSettlements", {
      tenantId: me.tenantId, driverId: driver._id, amount: due, trips: trips.length, method: args.method, reference,
      ...(note ? { note } : {}), sentBy: me._id, through,
      ...(args.method !== "cash" && account ? { account } : {}),
    });
    for (const b of trips) await ctx.db.patch("bookings", b._id, { feeShareSettlementId: id });
    const to = args.method === "cash" ? "in cash" : `to ${ACCOUNT_LABEL[account!.method]} ••••${account!.accountNumber.slice(-4)}`;
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "driver.fee_share_settled", entity: "driverSettlements", entityId: id, detail: `${formatPeso(due)} for ${trips.length} trips ${to}, ref ${reference}` });
    await addNotification(ctx, {
      tenantId: me.tenantId, profileId: driver.profileId, type: "system", title: "Weekly pay sent",
      body: `${formatPeso(due)} for ${trips.length} trip${trips.length === 1 ? "" : "s"} was paid to you ${args.method === "cash" ? "in cash" : `by ${METHOD_LABEL[args.method]}`}. Reference ${reference}.`,
      bookingId: null, read: false,
    });
    return id;
  },
});

/** The signed-in driver's pay: due on payday, coming next week, each trip and the payments recorded. */
export const mine = query({
  args: { onDate: v.optional(v.string()) },
  handler: async (ctx, { onDate }) => {
    const me = await requirePermission(ctx, "earnings:view_own");
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    if (!driver) return null;
    // Older web releases send no date: count every unsettled trip as owed, as before.
    const now = onDate ? middayOf(onDate) : Number.MAX_SAFE_INTEGER / 2;
    const trips = await earningTrips(ctx, driver._id);
    const split = splitOf(trips, now);
    const history = await ctx.db.query("driverSettlements").withIndex("by_driverId", (q) => q.eq("driverId", driver._id)).order("desc").take(20);
    return {
      // Kept for the previous web release.
      owed: split.due + split.upcoming, trips: split.dueTrips + split.upcomingTrips,
      due: split.due, dueTrips: split.dueTrips, upcoming: split.upcoming, upcomingTrips: split.upcomingTrips, settled: split.settled,
      nextPayday: onDate ? nextPayday(now) : null,
      account: driver.payoutAccount ? masked(driver.payoutAccount) : null,
      accountOnHoldUntil: onDate ? accountHoldUntil(driver.payoutAccountChangedAt, now) : null,
      lines: trips.slice(0, 50).map((b) => ({
        bookingId: b._id, at: earnedAt(b), pickup: b.pickup, amount: owedForTrip(b),
        kind: b.status === "cancelled" ? "late_cancel" as const : b.status === "no_show" ? "no_show" as const : "trip" as const,
        state: b.feeShareSettlementId !== undefined ? "paid" as const : isDueForPayout(earnedAt(b), now) ? "due" as const : "next_week" as const,
      })),
      history: history.map((r) => ({ at: r._creationTime, amount: r.amount, trips: r.trips, method: r.method, reference: r.reference })),
    };
  },
});

/**
 * The driver sets where their weekly pay goes. A first account is used at once; a change holds
 * payouts 48 hours and tells the driver and the admins, so a taken-over login cannot redirect pay.
 */
export const setMyPayoutAccount = mutation({
  args: accountInput,
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "earnings:view_own");
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    if (!driver || me.activeRole !== "driver") throw new ConvexError({ code: "forbidden" });
    const next = cleanPayoutAccount(args);
    const before = driver.payoutAccount;
    if (before && before.method === next.method && before.accountName === next.accountName && before.accountNumber === next.accountNumber) return null;
    await ctx.db.patch("drivers", driver._id, { payoutAccount: next, ...(before ? { payoutAccountChangedAt: Date.now() } : {}) });
    await audit(ctx, {
      tenantId: driver.tenantId, actorId: me._id, action: "payout.set_account", entity: "drivers", entityId: driver._id,
      detail: `${next.method} ••••${next.accountNumber.slice(-4)}${before ? ` (was ${before.method} ••••${before.accountNumber.slice(-4)})` : ""}`,
    });
    if (before) {
      const body = `${me.name} changed their payout account from ${ACCOUNT_LABEL[before.method]} ••••${before.accountNumber.slice(-4)} to ${ACCOUNT_LABEL[next.method]} ••••${next.accountNumber.slice(-4)}. Payouts wait ${ACCOUNT_CHANGE_HOLD_MS / 3_600_000} hours.`;
      await notifyActiveRoles(ctx, driver.tenantId, ["admin", "super_admin"], "Driver payout account changed", body);
      await addNotification(ctx, { tenantId: driver.tenantId, profileId: me._id, type: "system", title: "Payout account changed", body: `${body} If this was not you, contact Kadao now.`, bookingId: null, read: false });
    }
    return null;
  },
});
