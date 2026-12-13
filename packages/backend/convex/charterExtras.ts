import { CharterExtrasError, charterExtrasAmount, formatPeso } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { mutation } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { notify } from "./lib/booking";
import { notifyDriver } from "./lib/dispatch";

/**
 * Charter extras (decided 2026-12-07, built 2026-12-08): on a private ride under way, the driver asks
 * for waiting past the free time (two-way) or overtime and extra km (day tours), at the rates saved with
 * the booking. The tourist sees the exact amount and confirms or declines it; only a confirmed amount is
 * added to the cash the driver collects (dispatch.cashFor). Kadao takes nothing from extras.
 */

const extrasArgs = { waitingMinutes: v.number(), overtimeMinutes: v.number(), extraKm: v.number() };

/** The driver asks for extras on their charter under way. A new ask replaces one not answered yet. */
export const propose = mutation({
  args: { bookingId: v.id("bookings"), ...extrasArgs },
  returns: v.object({ amount: v.number() }),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "trip:run");
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!driver || !booking || booking.driverId !== driver._id) throw new ConvexError({ code: "booking_not_found" });
    if (!booking.charter || booking.charter.vehicle === "boat" || booking.status !== "in_progress") throw new ConvexError({ code: "extras_not_allowed" });
    if (booking.extras?.status === "confirmed") throw new ConvexError({ code: "extras_already_confirmed" });
    let amount: number;
    try {
      amount = charterExtrasAmount(booking.charter, args);
    } catch (error) {
      if (error instanceof CharterExtrasError) throw new ConvexError({ code: "invalid_extras" });
      throw error;
    }
    // Strictly increasing, so the tourist answers exactly the amount they saw.
    const proposedAt = Math.max(Date.now(), (booking.extras?.proposedAt ?? 0) + 1);
    await ctx.db.patch("bookings", booking._id, {
      extras: { waitingMinutes: args.waitingMinutes, overtimeMinutes: args.overtimeMinutes, extraKm: args.extraKm, amount, status: "proposed", proposedAt },
    });
    await notify(ctx, booking, "Your driver asks for extras", `${formatPeso(amount)} in cash for ${describe(args)}. Confirm or decline it in the app; nothing is owed unless you confirm.`);
    return { amount };
  },
});

/** The tourist confirms or declines the exact extras the driver asked for. */
export const respond = mutation({
  args: { bookingId: v.id("bookings"), proposedAt: v.number(), accept: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || booking.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    if (!booking.extras || booking.extras.status !== "proposed" || booking.status !== "in_progress") throw new ConvexError({ code: "no_extras_to_confirm" });
    if (booking.extras.proposedAt !== args.proposedAt) throw new ConvexError({ code: "extras_changed" });
    await ctx.db.patch("bookings", booking._id, { extras: { ...booking.extras, status: args.accept ? "confirmed" : "declined" } });
    const driver = booking.driverId ? await ctx.db.get("drivers", booking.driverId) : null;
    if (driver) {
      await notifyDriver(ctx, driver, args.accept ? "Extras confirmed" : "Extras declined", args.accept
        ? `The passenger confirmed ${formatPeso(booking.extras.amount)}. Collect it in cash at the end of the trip.`
        : "The passenger declined the extras. Collect nothing extra.", booking._id);
    }
    return null;
  },
});

function describe(x: { waitingMinutes: number; overtimeMinutes: number; extraKm: number }) {
  const parts = [];
  if (x.waitingMinutes > 0) parts.push(`${x.waitingMinutes} min of waiting`);
  if (x.overtimeMinutes > 0) parts.push(`${x.overtimeMinutes} min past the package`);
  if (x.extraKm > 0) parts.push(`${x.extraKm} extra km`);
  return parts.join(", ");
}
