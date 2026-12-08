import { driverFeeShareOf, formatPeso } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { addNotification } from "./lib/notifications";

/**
 * What Kadao owes each driver, on completed and no-show trips: for a private charter paid online, the
 * fare less Kadao's commission plus their part of the booking fee; for an older cash-fare trip, only
 * their part of the fee (driverFeeShareOf). A booked ride the tourist cancelled late pays the driver
 * their part of the fare (bookings.lateCancel). Kadao pays drivers weekly outside the app (cash, GCash,
 * Maya or bank) and the admin records each payment with its reference; a settlement covers every
 * unsettled trip of the driver at that moment.
 */

const EARNED = ["completed", "no_show", "cancelled"] as const;
const MAX_TRIPS = 1000;
const METHOD_LABEL = { cash: "cash", gcash: "GCash", maya: "Maya", bank: "bank transfer" } as const;

/** What Kadao owes the driver for one trip: done or no-show, or their part of a late cancellation. */
export const owedForTrip = (b: Doc<"bookings">) =>
  b.status === "cancelled" ? b.lateCancel?.driverFee ?? 0 : driverFeeShareOf(b.quote);

/** Trips whose pay is earned and not settled yet, with the amount owed. */
async function unsettled(ctx: QueryCtx, driverId: Id<"drivers">) {
  const trips: Doc<"bookings">[] = [];
  for (const status of EARNED) {
    const rows = await ctx.db.query("bookings").withIndex("by_driverId_and_status", (q) => q.eq("driverId", driverId).eq("status", status)).take(MAX_TRIPS);
    trips.push(...rows.filter((b) => b.feeShareSettlementId === undefined && owedForTrip(b) > 0));
  }
  return { trips, owed: trips.reduce((sum, b) => sum + owedForTrip(b), 0) };
}

async function settledTotal(ctx: QueryCtx, driverId: Id<"drivers">) {
  const rows = await ctx.db.query("driverSettlements").withIndex("by_driverId", (q) => q.eq("driverId", driverId)).order("desc").take(500);
  return { total: rows.reduce((sum, r) => sum + r.amount, 0), last: rows[0] ?? null, count: rows.length };
}

/** Every driver with a fee share owed or paid: what is owed now and the last settlement. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "payout:manage");
    const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).take(300);
    const rows = [];
    for (const d of drivers) {
      const [{ owed, trips }, settled] = await Promise.all([unsettled(ctx, d._id), settledTotal(ctx, d._id)]);
      if (owed === 0 && settled.count === 0) continue;
      const profile = await ctx.db.get("profiles", d.profileId);
      rows.push({
        driverId: d._id, name: profile?.name ?? "Driver", plate: d.plate, licenseNo: d.licenseNo ?? d.todaMemberNo ?? "", status: d.status,
        owed, trips: trips.length, settled: settled.total,
        last: settled.last ? { at: settled.last._creationTime, amount: settled.last.amount, reference: settled.last.reference, method: settled.last.method } : null,
      });
    }
    return rows.sort((a, b) => b.owed - a.owed);
  },
});

/** Record that the driver was paid everything owed now (amount must match, so nothing is paid twice). */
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
    const reference = args.reference.trim();
    const note = args.note?.trim();
    if (reference.length < 3 || reference.length > 80 || (note && note.length > 300)) throw new ConvexError({ code: "invalid_reference" });
    const { owed, trips } = await unsettled(ctx, driver._id);
    if (owed <= 0) throw new ConvexError({ code: "nothing_to_settle" });
    // The amount shown to the admin must still be what is owed: a trip finished meanwhile changes it.
    if (args.amount !== owed) throw new ConvexError({ code: "settlement_amount_changed", owed });
    const id = await ctx.db.insert("driverSettlements", {
      tenantId: me.tenantId, driverId: driver._id, amount: owed, trips: trips.length, method: args.method, reference,
      ...(note ? { note } : {}), sentBy: me._id,
    });
    for (const b of trips) await ctx.db.patch("bookings", b._id, { feeShareSettlementId: id });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "driver.fee_share_settled", entity: "driverSettlements", entityId: id, detail: `${formatPeso(owed)} for ${trips.length} trips by ${args.method}, ref ${reference}` });
    await addNotification(ctx, {
      tenantId: me.tenantId, profileId: driver.profileId, type: "system", title: "Trip earnings paid",
      body: `${formatPeso(owed)} for ${trips.length} trip${trips.length === 1 ? "" : "s"} was paid to you by ${METHOD_LABEL[args.method]}. Reference ${reference}.`,
      bookingId: null, read: false,
    });
    return id;
  },
});

/** The signed-in driver's share owed now and the settlements recorded. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "earnings:view_own");
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    if (!driver) return null;
    const { owed, trips } = await unsettled(ctx, driver._id);
    const history = await ctx.db.query("driverSettlements").withIndex("by_driverId", (q) => q.eq("driverId", driver._id)).order("desc").take(20);
    return { owed, trips: trips.length, history: history.map((r) => ({ at: r._creationTime, amount: r.amount, trips: r.trips, method: r.method, reference: r.reference })) };
  },
});
