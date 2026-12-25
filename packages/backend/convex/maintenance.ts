import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { unpaidExpiresAt } from "./lib/bookingRules";
import { IDEMPOTENCY_TTL_MS } from "./lib/idempotency";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { configToday, operationsVersionInForce } from "./lib/tenant";
import { localDate } from "./lib/time";
import { endOrder } from "./lib/endOrder";

const BATCH = 500;

/** Delete idempotency keys older than a day, in batches. */
export const purgeIdempotencyKeys = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db.query("idempotencyKeys").withIndex("by_createdAt", (q) => q.lt("createdAt", Date.now() - IDEMPOTENCY_TTL_MS)).take(BATCH);
    for (const row of old) await ctx.db.delete("idempotencyKeys", row._id);
    if (old.length === BATCH) await ctx.scheduler.runAfter(0, internal.maintenance.purgeIdempotencyKeys, {});
    return null;
  },
});

/**
 * Close unpaid rides, tours and restaurant orders that can no longer be paid, so they leave "upcoming".
 * A QR payment waiting for the admin keeps its booking open.
 */
export const expireUnpaid = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    let closed = 0;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      if (!(await operationsVersionInForce(ctx, tenant._id, localDate(now)))) continue;
      const { queue, restaurants } = await configToday(ctx, tenant._id);
      const bookings = await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "pending_payment")).take(BATCH);
      for (const b of bookings) {
        // The way back of a two-way ride is paid with the way there.
        const paidWith = b.returnOf ? await ctx.db.get("bookings", b.returnOf) : b;
        const live = paidWith?.status === "pending_payment" ? paidWith : b;
        if (now < unpaidExpiresAt(live, queue.payWithinMinutes) || await manualPaymentWaiting(ctx, live._id)) continue;
        await ctx.db.patch("bookings", b._id, { status: "cancelled" });
        closed++;
      }
      const orders = await ctx.db.query("restaurantOrders").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "pending_payment")).take(BATCH);
      for (const o of orders) {
        if (now < Date.parse(`${o.date}T${o.time}:00+08:00`) - restaurants.payCutoffMinutes * 60_000 || await manualPaymentWaiting(ctx, o._id)) continue;
        await endOrder(ctx, o, { how: "never_paid", by: "kadao" });
        closed++;
      }
    }
    return closed;
  },
});
