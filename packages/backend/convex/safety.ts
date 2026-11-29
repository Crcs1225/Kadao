import { ConvexError, v } from "convex/values";

import { internalMutation, mutation, query } from "./_generated/server";
import { requirePermission, requireProfile } from "./lib/auth";
import { audit } from "./lib/audit";
import { takeDriverOffDuty } from "./lib/dispatch";
import { DAY_MS } from "./lib/time";

/** Report categories. Serious ones suspend the driver until the admin reviews them (D-09). */
export const REPORT_CATEGORIES = {
  overcharging: { label: "Asked for more than the fare", serious: false },
  rude: { label: "Rude or unprofessional", serious: false },
  route: { label: "Wrong or long route", serious: false },
  unsafe_driving: { label: "Unsafe driving", serious: true },
  harassment: { label: "Harassment or threats", serious: true },
  other: { label: "Something else", serious: false },
} as const;
type Category = keyof typeof REPORT_CATEGORIES;
const category = v.union(...(Object.keys(REPORT_CATEGORIES) as Category[]).map((c) => v.literal(c)));

const SOS_DEDUPE_MS = 30 * 1000;

/**
 * D-09: record an SOS press. The phone shares the location itself (share sheet / SMS); this only
 * logs it so the LGU sees incidents. Works with or without a booking, and without a location.
 */
export const logSos = mutation({
  args: { bookingId: v.union(v.id("bookings"), v.null()), lat: v.union(v.number(), v.null()), lng: v.union(v.number(), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    let bookingId = args.bookingId;
    if (bookingId) {
      const booking = await ctx.db.get("bookings", bookingId);
      // Only the tourist or the driver of the booking can attach it.
      const driver = booking?.driverId ? await ctx.db.get("drivers", booking.driverId) : null;
      if (!booking || (booking.touristId !== me._id && driver?.profileId !== me._id)) bookingId = null;
    }
    const valid = (n: number | null, max: number) => (n !== null && Number.isFinite(n) && Math.abs(n) <= max ? n : null);
    const lat = valid(args.lat, 90);
    const lng = valid(args.lng, 180);
    const located = lat !== null && lng !== null;
    // Repeated presses within 30 s are one incident: keeps the LGU count honest and the table small.
    const last = await ctx.db.query("sosEvents").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").first();
    if (last && last._creationTime > Date.now() - SOS_DEDUPE_MS &&
        last.tenantId === me.tenantId && (!last.bookingId || !bookingId || last.bookingId === bookingId)) {
      if ((located && (last.lat == null || last.lng == null)) || (!last.bookingId && bookingId)) {
        await ctx.db.patch("sosEvents", last._id, {
          bookingId: last.bookingId ?? bookingId,
          ...(located && (last.lat == null || last.lng == null) ? { lat, lng, located: true } : {}),
        });
      }
      return null;
    }
    await ctx.db.insert("sosEvents", { tenantId: me.tenantId, profileId: me._id, bookingId, lat: located ? lat : null, lng: located ? lng : null, located });
    return null;
  },
});

/** Upload URL for a report photo (stored in Convex file storage; shown only to the admin). */
export const generateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requirePermission(ctx, "booking:report");
    return await ctx.storage.generateUploadUrl();
  },
});

/** D-09: report the driver of one of the caller's bookings. A serious report suspends the driver. */
export const createReport = mutation({
  args: { bookingId: v.id("bookings"), category, text: v.string(), photoId: v.union(v.id("_storage"), v.null()) },
  returns: v.object({ suspended: v.boolean() }),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:report");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || booking.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    if (!booking.driverId) throw new ConvexError({ code: "no_driver_to_report" });
    const text = args.text.trim();
    if (text.length > 1000) throw new ConvexError({ code: "report_too_long" });
    if (args.photoId) {
      const meta = await ctx.db.system.get("_storage", args.photoId);
      if (!meta || !meta.contentType?.startsWith("image/") || meta.size > 10 * 1024 * 1024) throw new ConvexError({ code: "invalid_photo" });
    }
    // One report per booking: a retried submit must not file (and suspend) twice.
    const existing = await ctx.db.query("reports").withIndex("by_bookingId_and_reporterId", (q) => q.eq("bookingId", booking._id).eq("reporterId", me._id)).first();
    if (existing) throw new ConvexError({ code: "already_reported" });
    const { serious } = REPORT_CATEGORIES[args.category];
    const reportId = await ctx.db.insert("reports", {
      tenantId: booking.tenantId,
      bookingId: booking._id,
      reporterId: me._id,
      driverId: booking.driverId,
      category: args.category,
      serious,
      text,
      photoIds: args.photoId ? [args.photoId] : [],
      status: "open",
    });
    if (serious) {
      const driver = await ctx.db.get("drivers", booking.driverId);
      if (driver && driver.status === "approved") {
        await ctx.db.patch("drivers", driver._id, { status: "suspended" });
        await audit(ctx, { tenantId: booking.tenantId, actorId: null, action: "driver.auto_suspend", entity: "drivers", entityId: driver._id, detail: `serious report ${reportId} (${args.category})` });
        await takeDriverOffDuty(ctx, { ...driver, status: "suspended" });
      }
    }
    return { suspended: serious };
  },
});

/** Categories for the report form. */
export const reportCategories = query({
  args: {},
  handler: async () => (Object.entries(REPORT_CATEGORIES) as [Category, (typeof REPORT_CATEGORIES)[Category]][]).map(([id, c]) => ({ id, ...c })),
});

/** Privacy policy: precise SOS locations are kept 30 days, then only the event (count) remains. */
export const SOS_LOCATION_RETENTION_DAYS = 30;

/** Daily job (crons.ts): drop coordinates from SOS events older than the retention period. */
export const purgeOldSosLocations = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - SOS_LOCATION_RETENTION_DAYS * DAY_MS;
    const old = await ctx.db.query("sosEvents").withIndex("by_located", (q) => q.eq("located", true).lt("_creationTime", cutoff)).take(500);
    for (const e of old) await ctx.db.patch("sosEvents", e._id, { lat: null, lng: null, located: false });
    return old.length;
  },
});
