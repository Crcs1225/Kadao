import { ConvexError, v } from "convex/values";

import { action, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission, requireProfile } from "./lib/auth";
import { audit } from "./lib/audit";
import { manilaWhen, offerNext, openOfferForDriver } from "./lib/dispatch";
import { DAY_MS } from "./lib/time";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";

/** Serious reports are flagged for staff review and prevent future automatic rematching. */
export const REPORT_CATEGORIES = {
  driver_no_show: { label: "The driver didn't come", serious: false },
  overcharging: { label: "Asked for more than the price", serious: false },
  charge: { label: "Wrong price or payment problem", serious: false },
  lost_item: { label: "I left something in the vehicle", serious: false },
  rude: { label: "Rude or unprofessional", serious: false },
  route: { label: "Wrong or long route", serious: false },
  unsafe_driving: { label: "Unsafe driving", serious: true },
  harassment: { label: "Harassment or threats", serious: true },
  other: { label: "Something else", serious: false },
} as const;
type Category = keyof typeof REPORT_CATEGORIES;
/** Money problems go to the admin's Complaints page; everything else to Safety reports. */
export const DISPUTE_CATEGORIES: readonly string[] = ["overcharging", "charge"];
const category = v.union(...(Object.keys(REPORT_CATEGORIES) as Category[]).map((c) => v.literal(c)));

const SOS_DEDUPE_MS = 30 * 1000;
/** Staff are texted about the same person at most this often; every press still reaches the app and email. */
const SOS_SMS_EVERY_MS = 5 * 60_000;

/**
 * D-09: record an SOS press. The phone shares the location itself (share sheet / SMS); this
 * logs it as an incident and alerts the admins at once. Works with or without a booking, and without a location.
 */
export const logSos = mutation({
  args: {
    bookingId: v.union(v.id("bookings"), v.null()), lat: v.union(v.number(), v.null()), lng: v.union(v.number(), v.null()),
    /** From the phone app, which keeps an SOS until it is sent: when it was pressed, and its own id for it. */
    at: v.optional(v.number()), clientEventId: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const { clientEventId } = args;
    if (clientEventId !== undefined) {
      if (clientEventId.length < 8 || clientEventId.length > 80) throw new ConvexError({ code: "invalid_event_id" });
      const sent = await ctx.db.query("sosEvents").withIndex("by_clientEventId", (q) => q.eq("clientEventId", clientEventId)).first();
      if (sent) return null;
    }
    const late = args.at !== undefined && Number.isFinite(args.at) && Date.now() - args.at > 2 * 60_000;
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
    if (last && last.acknowledgedAt === undefined && last._creationTime > Date.now() - SOS_DEDUPE_MS &&
        last.tenantId === me.tenantId && (!last.bookingId || !bookingId || last.bookingId === bookingId)) {
      if ((located && (last.lat == null || last.lng == null)) || (!last.bookingId && bookingId)) {
        await ctx.db.patch("sosEvents", last._id, {
          bookingId: last.bookingId ?? bookingId,
          ...(located && (last.lat == null || last.lng == null) ? { lat, lng, located: true } : {}),
        });
      }
      return null;
    }
    await ctx.db.insert("sosEvents", { tenantId: me.tenantId, profileId: me._id, bookingId, lat: located ? lat : null, lng: located ? lng : null, located, ...(late ? { pressedAt: args.at } : {}), ...(clientEventId ? { clientEventId } : {}) });
    // At once: the 5-minute check in opsWatch is only a reminder that nobody answered.
    const trip = bookingId ? await ctx.db.get("bookings", bookingId) : null;
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "SOS: call now", `${me.name}${me.phone ? ` (${me.phone})` : ""} pressed SOS${trip ? ` on trip ${trip.tripCode}` : ""}${late ? ` at ${manilaWhen(args.at!)}, where there was no signal` : ""}. Call them now and open Safety reports for their location.`, "sos",
      !last || last.acknowledgedAt !== undefined || last._creationTime < Date.now() - SOS_SMS_EVERY_MS);
    return null;
  },
});

const reportFields = { bookingId: v.id("bookings"), category, text: v.string() };
const reportResult = v.object({ suspended: v.boolean() });

/**
 * Who a report about this booking is about. Giving up on a late driver takes them off the booking, so
 * "The driver didn't come" looks for the driver the tourist gave up on before the one assigned now.
 */
export async function driverToReport(ctx: QueryCtx, booking: Doc<"bookings">, category?: Category): Promise<Id<"drivers"> | null> {
  if (booking.driverId && category !== "driver_no_show") return booking.driverId;
  const events = await ctx.db.query("tripEvents").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).order("desc").take(50);
  return events.find((e) => e.type === "driver_late")?.driverId ?? booking.driverId;
}

async function reportableBooking(ctx: QueryCtx, bookingId: Id<"bookings">, category?: Category) {
  const me = await requirePermission(ctx, "booking:report");
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking || booking.touristId !== me._id || booking.tenantId !== me.tenantId) throw new ConvexError({ code: "booking_not_found" });
  const driverId = await driverToReport(ctx, booking, category);
  if (!driverId) throw new ConvexError({ code: "no_driver_to_report" });
  const existing = await ctx.db.query("reports").withIndex("by_bookingId_and_reporterId", (q) => q.eq("bookingId", bookingId).eq("reporterId", me._id)).first();
  if (existing) throw new ConvexError({ code: "already_reported" });
  return { me, booking, driverId };
}

export const createReport = mutation({
  args: { ...reportFields, photoId: v.null() },
  returns: reportResult,
  handler: async (ctx, args) => await saveReport(ctx, args),
});

export const reportUploadAccess = internalQuery({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    await reportableBooking(ctx, bookingId);
    return null;
  },
});

export const submitReport = action({
  args: { ...reportFields, photo: v.optional(v.object({ bytes: v.bytes(), mime: v.string() })) },
  returns: reportResult,
  handler: async (ctx, { photo, ...args }): Promise<{ suspended: boolean }> => {
    if (args.text.trim().length > 1000) throw new ConvexError({ code: "report_too_long" });
    let photoId: Id<"_storage"> | null = null;
    if (photo) {
      await ctx.runQuery(internal.safety.reportUploadAccess, { bookingId: args.bookingId });
      if (!validPhoto(photo.bytes, photo.mime)) throw new ConvexError({ code: "invalid_photo" });
      await ctx.runMutation(internal.media.reserveUpload, { bytes: photo.bytes.byteLength });
      photoId = await ctx.storage.store(new Blob([photo.bytes], { type: photo.mime }));
    }
    try {
      return await ctx.runMutation(internal.safety.commitReport, { ...args, photoId });
    } catch (error) {
      if (photoId) await ctx.storage.delete(photoId);
      throw error;
    }
  },
});

export const commitReport = internalMutation({
  args: { ...reportFields, photoId: v.union(v.id("_storage"), v.null()) },
  returns: reportResult,
  handler: async (ctx, args) => await saveReport(ctx, args),
});

function validPhoto(data: ArrayBuffer, mime: string) {
  if (data.byteLength > 900_000) return false;
  const bytes = new Uint8Array(data);
  if (mime === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  if (mime === "image/webp") {
    const header = String.fromCharCode(...bytes.slice(0, 12));
    return header.startsWith("RIFF") && header.endsWith("WEBP");
  }
  return false;
}

async function saveReport(ctx: MutationCtx, args: { bookingId: Id<"bookings">; category: Category; text: string; photoId: Id<"_storage"> | null }) {
  const { me, booking, driverId } = await reportableBooking(ctx, args.bookingId, args.category);
  const text = args.text.trim();
  if (text.length > 1000) throw new ConvexError({ code: "report_too_long" });
  const { serious } = REPORT_CATEGORIES[args.category];
  const reportId = await ctx.db.insert("reports", {
    tenantId: booking.tenantId,
    bookingId: booking._id,
    reporterId: me._id,
    driverId,
    category: args.category,
    serious,
    text,
    photoIds: args.photoId ? [args.photoId] : [],
    status: "open",
  });
  const label = REPORT_CATEGORIES[args.category].label;
  await notifyActiveRoles(ctx, booking.tenantId, ["admin", "super_admin"], serious ? "Urgent report" : "New report", `${label}: trip ${booking.tripCode}. Open Complaints or Safety reports to answer.`, "reports");
  if (args.category === "lost_item") {
    // The driver may still have the item: tell them, so they can bring it back through the booking chat.
    const driver = await ctx.db.get("drivers", driverId);
    if (driver) {
      await addNotification(ctx, {
        tenantId: booking.tenantId, profileId: driver.profileId, title: "A passenger left something",
        body: `Your passenger on trip ${booking.tripCode} left something in your vehicle${text ? `: ${text.slice(0, 200)}` : ""}. Please keep it safe; Kadao will contact you.`,
        bookingId: booking._id,
      });
    }
  }
  if (serious) {
    await audit(ctx, { tenantId: booking.tenantId, actorId: me._id, action: "report.serious_filed", entity: "reports", entityId: reportId, detail: args.category });
    const offer = await openOfferForDriver(ctx, driverId);
    const offeredTrip = offer ? await ctx.db.get("bookings", offer.bookingId) : null;
    if (offer && offeredTrip?.status === "offering" && offeredTrip.touristId === me._id) {
      await ctx.db.patch("offers", offer._id, { response: "expired" });
      await offerNext(ctx, offeredTrip._id);
    }
  }
  return { suspended: false };
}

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
