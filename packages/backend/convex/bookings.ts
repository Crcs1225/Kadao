import { quoteRide } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { optionalProfile, requirePermission, requireProfile } from "./lib/auth";
import { notify, refundToCredit, withdrawOffers } from "./lib/booking";
import { dispatchWaiting, offerNext } from "./lib/dispatch";
import { appendCredit, availableCredit } from "./lib/ledger";
import { fareTableFor, settingsInForce } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = () => "BLN-" + Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");

/** Trip codes must be unique: drivers verify them offline. Retries, then lengthens the code. */
async function uniqueTripCode(ctx: QueryCtx): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    const taken = await ctx.db
      .query("bookings")
      .withIndex("by_tripCode", (q) => q.eq("tripCode", code))
      .first();
    if (!taken) return code;
  }
  return randomCode() + "-" + Date.now().toString(36).slice(-3).toUpperCase();
}

/** Unpaid bookings a tourist may hold at once (anti-spam; they never reach drivers). */
const MAX_UNPAID = 3;

async function ownBooking(ctx: QueryCtx, bookingId: Id<"bookings">): Promise<{ me: Doc<"profiles">; booking: Doc<"bookings"> }> {
  const me = await requireProfile(ctx);
  const booking = await ctx.db.get("bookings", bookingId);
  // Same error for "missing" and "not yours" so ids can't be probed.
  if (!booking || booking.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
  return { me, booking };
}


/**
 * D-03: create a ride booking. The quote is computed here from the fare table and settings in force;
 * the client sends only where and when. Pilot: same-day or next-day only (advance booking is Phase 2).
 */
export const createRide = mutation({
  args: {
    destinationSlug: v.string(),
    pickup: v.string(),
    pickupAt: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const now = Date.now();
    const pickupAt = args.pickupAt ?? now;
    if (!Number.isSafeInteger(pickupAt) || pickupAt < now - 5 * 60 * 1000 || pickupAt >= now + 2 * DAY_MS) {
      throw new ConvexError({ code: "advance_booking_unavailable" });
    }
    const today = localDate(now);
    const tomorrow = localDate(now + DAY_MS);
    const pickupDay = localDate(pickupAt);
    if (pickupDay !== today && pickupDay !== tomorrow) {
      throw new ConvexError({ code: "advance_booking_unavailable" });
    }
    if (args.pickup.trim().length === 0 || args.pickup.length > 120) throw new ConvexError({ code: "invalid_pickup" });

    const unpaid = await ctx.db
      .query("bookings")
      .withIndex("by_touristId_and_status", (q) => q.eq("touristId", me._id).eq("status", "pending_payment"))
      .take(MAX_UNPAID);
    if (unpaid.length >= MAX_UNPAID) {
      throw new ConvexError({ code: "too_many_unpaid" });
    }

    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const table = await fareTableFor(ctx, tenant._id, pickupDay);
    const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, pickupDay);
    if (!table.entries.some((e) => e.destinationId === args.destinationSlug)) {
      throw new ConvexError({ code: "unknown_destination" });
    }
    const q = quoteRide(table, args.destinationSlug, config);

    const terminal = await ctx.db
      .query("terminals")
      .withIndex("by_tenantId", (x) => x.eq("tenantId", tenant._id))
      .first();
    if (!terminal) throw new ConvexError({ code: "no_terminal" });

    return await ctx.db.insert("bookings", {
      tenantId: tenant._id,
      touristId: me._id,
      terminalId: terminal._id,
      kind: "ride",
      status: "pending_payment",
      pickup: args.pickup.trim(),
      ...(args.pickupAt !== null ? { pickupAt } : {}),
      destinationSlug: args.destinationSlug,
      tourId: null,
      quote: {
        fare: q.fare,
        bookingFee: q.bookingFee,
        deposit: q.deposit,
        total: q.total,
        driverShare: q.split.driver,
        platformShare: q.split.platform,
        fareTableVersion: q.fareTableVersion,
        settingsVersion,
      },
      driverId: null,
      tripCode: await uniqueTripCode(ctx),
    });
  },
});

/**
 * Demo checkout: pays the booking fee (never the fare — that is cash to the driver).
 * Credit is applied first. `simulateFailure` lets the demo show a failed payment.
 * Phase 1 replaces this with the payment aggregator + webhook.
 */
export const payBookingFee = mutation({
  args: {
    bookingId: v.id("bookings"),
    method: v.union(v.literal("gcash"), v.literal("maya")),
    simulateFailure: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { me, booking } = await ownBooking(ctx, args.bookingId);
    if (booking.status !== "pending_payment") throw new ConvexError({ code: "already_paid" });

    const fee = booking.quote.bookingFee + booking.quote.deposit;
    const credit = await availableCredit(ctx, me._id);
    const creditApplied = Math.min(credit, fee);
    const toCharge = fee - creditApplied;
    const reference = `DEMO-${args.method.toUpperCase()}-${booking.tripCode}`;

    if (args.simulateFailure && toCharge > 0) {
      await ctx.db.insert("payments", { tenantId: booking.tenantId, bookingId: booking._id, profileId: me._id, method: args.method, amount: toCharge, creditApplied: 0, reference, status: "failed" });
      return { status: "failed" as const };
    }

    if (creditApplied > 0) {
      await appendCredit(ctx, { tenantId: booking.tenantId, profileId: me._id, kind: "debit_checkout", amount: creditApplied, ref: booking._id }, credit);
    }
    await ctx.db.insert("payments", {
      tenantId: booking.tenantId,
      bookingId: booking._id,
      profileId: me._id,
      method: toCharge === 0 ? "credit" : args.method,
      amount: toCharge,
      creditApplied,
      reference,
      status: "paid",
    });
    if (booking.pickupAt !== undefined && booking.pickupAt > Date.now()) {
      await ctx.db.patch("bookings", booking._id, { status: "offering", dispatchScheduled: true });
      await ctx.scheduler.runAt(booking.pickupAt, internal.bookings.dispatchScheduledRide, { bookingId: booking._id });
      await notify(ctx, booking, "Ride scheduled", "Your booking fee is paid. We'll look for a TODA driver at your scheduled pickup time.");
    } else {
      await ctx.db.patch("bookings", booking._id, { status: "offering" });
      await startDispatch(ctx, booking);
    }
    return { status: "paid" as const, reference, creditApplied, charged: toCharge };
  },
});

async function startDispatch(ctx: MutationCtx, booking: Doc<"bookings">) {
  await notify(ctx, booking, "Finding your driver", "Your booking fee is paid. We're offering your ride to the next TODA driver in line.");
  await offerNext(ctx, booking._id);
}

export const dispatchScheduledRide = internalMutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const booking = await ctx.db.get("bookings", bookingId);
    if (booking?.status === "offering" && booking.dispatchScheduled) {
      await ctx.db.patch("bookings", bookingId, { dispatchScheduled: false });
      await startDispatch(ctx, booking);
    }
    return null;
  },
});

/** Tourist cancels before a driver accepts: the paid fee becomes in-app credit. */
export const cancel = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, args) => {
    const { booking } = await ownBooking(ctx, args.bookingId);
    if (booking.status !== "pending_payment" && booking.status !== "offering") {
      throw new ConvexError({ code: "cannot_cancel", status: booking.status });
    }
    let credited = 0;
    await ctx.db.patch("bookings", booking._id, { status: "cancelled" });
    if (booking.status === "offering") {
      credited = await refundToCredit(ctx, booking);
      await withdrawOffers(ctx, booking);
      // The driver who held the offer is free again: give them the next waiting booking.
      await dispatchWaiting(ctx, booking.terminalId);
    }
    return { credited };
  },
});

async function present(ctx: QueryCtx, b: Doc<"bookings">) {
  const destination = b.destinationSlug
    ? await ctx.db
        .query("destinations")
        .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", b.tenantId).eq("slug", b.destinationSlug!))
        .unique()
    : null;
  const tour = b.tourId ? await ctx.db.get("tours", b.tourId) : null;
  let driver = null;
  if (b.driverId) {
    const d = await ctx.db.get("drivers", b.driverId);
    const p = d ? await ctx.db.get("profiles", d.profileId) : null;
    if (d && p) {
      driver = {
        _id: d._id, name: p.name, plate: d.plate, vehicleDescription: d.vehicleDescription,
        rating: d.rating, tripCount: d.tripCount, demoPortrait: d.demoPortrait ?? false,
        photoUrl: d.photoId ? await ctx.storage.getUrl(d.photoId) : null,
      };
    }
  }
  return {
    _id: b._id,
    _creationTime: b._creationTime,
    kind: b.kind,
    status: b.status,
    pickup: b.pickup,
    pickupAt: b.pickupAt ?? null,
    dispatchScheduled: b.status === "offering" && b.dispatchScheduled === true,
    destinationName: destination?.name ?? tour?.name ?? "",
    quote: b.quote,
    tripCode: b.tripCode,
    driver,
  };
}

export const get = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, args) => {
    const { booking } = await ownBooking(ctx, args.bookingId);
    const payment = await ctx.db
      .query("payments")
      .withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id))
      .filter((q) => q.eq(q.field("status"), "paid"))
      .first();
    return { ...(await present(ctx, booking)), payment: payment ? { method: payment.method, reference: payment.reference, amount: payment.amount, creditApplied: payment.creditApplied } : null };
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return [];
    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_touristId", (q) => q.eq("touristId", me._id))
      .order("desc")
      .take(50);
    return await Promise.all(rows.map((b) => present(ctx, b)));
  },
});

export const creditBalance = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return 0;
    return availableCredit(ctx, me._id);
  },
});
