import { addDays, canCheckInOn, checkInFromQr, CHECK_IN_QR_FROM, CHECK_IN_TOKEN_LENGTH, dayRange, MISSED_SCAN_WARNING, passable, scannable, unscannedStay, unscannedTour, dayText, type CheckInKind, type PassFacts } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { optionalProfile, requirePermission, requireProfile } from "./lib/auth";
import { audit } from "./lib/audit";
import { notifyBooking } from "./lib/notifications";
import { requireInTown } from "./lib/town";
import { ownResort } from "./lib/stays";
import { localDate } from "./lib/time";
import { finishTour, ownGuide, tourEnded } from "./guides";
import { settleOnCancel } from "./guideFees";
import { partnerLetDown } from "./lib/reliability";
import { finishStay } from "./resorts";
import { closeOrder } from "./restaurantOrders";

/**
 * Check-in QR (2026-12-20). The tourist shows a QR on a stay, food order or guided tour; the partner scans it when the
 * tourist arrives. The scan is the only proof the tourist came (rules in packages/core checkIn.ts).
 */

const bookingTables = { stay: "resortBookings", food: "restaurantOrders", tour: "guideBookings" } as const satisfies Record<CheckInKind, string>;

function bookingTable(kind: CheckInKind) {
  return bookingTables[kind];
}

const kind = v.union(v.literal("stay"), v.literal("food"), v.literal("tour"));

/** The town's name for messages (Bolinao is only the first tenant). */
async function townName(ctx: QueryCtx, tenantId: Id<"tenants">) {
  return (await ctx.db.get("tenants", tenantId))?.name ?? "town";
}

function newToken() {
  const bytes = new Uint8Array(CHECK_IN_TOKEN_LENGTH / 2);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The tourist's own booking of this kind, or an error (another tourist's id is refused). */
async function touristBooking(ctx: QueryCtx, me: Doc<"profiles">, k: CheckInKind, id: string) {
  const table = bookingTable(k);
  const docId = ctx.db.normalizeId(table, id);
  const doc = docId ? await ctx.db.get(table, docId) : null;
  if (!doc || doc.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
  return doc;
}

/**
 * The tourist's check-in QR for one booking: the same token every time, made the first time it is asked for while the
 * booking can be checked in (confirmed and paid, not over). Also returns when it was scanned, for the tourist's
 * tracker. Null when there is no QR and the booking cannot get one.
 */
export const myPass = mutation({
  args: { kind, bookingId: v.string() },
  returns: v.union(v.null(), v.object({ token: v.string(), scannedAt: v.union(v.number(), v.null()), finishedAt: v.union(v.number(), v.null()) })),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const booking = await touristBooking(ctx, me, args.kind, args.bookingId);
    const existing = await ctx.db.query("checkIns").withIndex("by_kind_and_bookingId", (q) => q.eq("kind", args.kind).eq("bookingId", booking._id)).unique();
    if (existing) return { token: existing.token, scannedAt: existing.scannedAt ?? null, finishedAt: existing.finishedAt ?? null };
    if (!passable(passFacts(args.kind, booking))) return null;
    const token = newToken();
    await ctx.db.insert("checkIns", { tenantId: booking.tenantId, kind: args.kind, bookingId: booking._id, touristId: me._id, token });
    return { token, scannedAt: null, finishedAt: null };
  },
});

/**
 * When the tourist's QR was scanned, live: the open QR ticks each step off the moment the partner scans it. Null when
 * the booking has no QR yet, or for anyone but the booking's tourist.
 */
export const passScans = query({
  args: { kind, bookingId: v.string() },
  returns: v.union(v.null(), v.object({ scannedAt: v.union(v.number(), v.null()), finishedAt: v.union(v.number(), v.null()) })),
  handler: async (ctx, args) => {
    const me = await optionalProfile(ctx);
    if (!me) return null;
    const docId = ctx.db.normalizeId(bookingTable(args.kind), args.bookingId);
    if (!docId) return null;
    const pass = await ctx.db.query("checkIns").withIndex("by_kind_and_bookingId", (q) => q.eq("kind", args.kind).eq("bookingId", docId)).unique();
    if (!pass || pass.touristId !== me._id) return null;
    return { scannedAt: pass.scannedAt ?? null, finishedAt: pass.finishedAt ?? null };
  },
});

/** The booking's facts for the check-in rules in core (checkIn.ts). */
function passFacts(k: CheckInKind, booking: Doc<"resortBookings"> | Doc<"restaurantOrders"> | Doc<"guideBookings">): PassFacts {
  if (k === "stay") {
    const stay = booking as Doc<"resortBookings">;
    return { kind: "stay", status: stay.status, completed: stay.completedAt !== undefined, needsPayment: !!stay.stayQuote, paid: !!stay.chargeId };
  }
  if (k === "food") {
    const order = booking as Doc<"restaurantOrders">;
    return { kind: "food", status: order.status, delivery: (order.fulfillment ?? "dine_in") === "delivery" };
  }
  const tour = booking as Doc<"guideBookings">;
  return { kind: "tour", status: tour.status, needsPayment: !!tour.fee, paid: !!tour.chargeId };
}

const step = v.union(v.literal("checked_in"), v.literal("completed"), v.literal("waiting"));

/**
 * The partner scans a tourist's check-in QR; each scan moves the booking to its next step, and the scans are the only
 * proof (rules in packages/core checkIn.ts):
 * - stay: arrival → checked in; from the check-out day → completed (the deposit goes to the place);
 * - tour: meeting → started; once its time is over → completed;
 * - food (dine-in, pickup): arrival → checked in; once the order is ready → served (the meal goes to the restaurant).
 * A scan with nothing to do yet ("waiting") says when to scan again. Only the booking's own partner can scan it.
 */
export const scan = mutation({
  args: { text: v.string() },
  returns: v.object({ kind, step, already: v.boolean(), guest: v.string(), detail: v.string() }),
  handler: async (ctx, { text }) => {
    const parsed = checkInFromQr(text);
    if (!parsed) throw new ConvexError({ code: "not_a_check_in_qr" });
    const pass = await ctx.db.query("checkIns").withIndex("by_token", (q) => q.eq("token", parsed.token)).unique();
    if (!pass || pass.kind !== parsed.kind) throw new ConvexError({ code: "check_in_not_found" });
    const guest = (await ctx.db.get("profiles", pass.touristId))?.name.split(" ")[0] ?? "Guest";
    const today = localDate(Date.now());
    const now = Date.now();
    const result = (s: "checked_in" | "completed" | "waiting", detail: string) => ({ kind: pass.kind, step: s, already: s === "waiting", guest, detail });

    if (pass.kind === "stay") {
      const { me, resort } = await ownResort(ctx);
      const stay = await ctx.db.get("resortBookings", pass.bookingId as Id<"resortBookings">);
      // Another place's guest looks the same as an unknown QR: the scanner learns nothing about it.
      if (!stay || stay.resortId !== resort._id) throw new ConvexError({ code: "check_in_not_found" });
      if (stay.completedAt !== undefined) return result("waiting", "This stay is already completed.");
      if (stay.checkedInAt === undefined) {
        if (!scannable(passFacts("stay", stay))) throw new ConvexError({ code: "check_in_not_open", status: stay.status });
        if (!canCheckInOn(today, stay.checkIn, stay.checkOut)) throw new ConvexError({ code: "check_in_wrong_day", from: stay.checkIn, through: stay.checkOut });
        await ctx.db.patch("resortBookings", stay._id, { checkedInAt: now });
        await recordScan(ctx, pass, me._id, now, "arrival", "stay.check_in");
        await notifyBooking(ctx, stay.tenantId, stay.touristId, `Checked in at ${resort.name}`, `Enjoy your stay in ${await townName(ctx, stay.tenantId)}! Show the same QR when you check out.`);
        return result("checked_in", `Stay ${stay.checkIn} to ${stay.checkOut}. Scan again at check-out.`);
      }
      if (today < stay.checkOut) return result("waiting", `Checked in. Scan again on the check-out day (${stay.checkOut}) to complete the stay.`);
      await finishStay(ctx, stay, { byScan: true });
      await recordScan(ctx, pass, me._id, now, "end", "stay.check_out");
      await notifyBooking(ctx, stay.tenantId, stay.touristId, `Checked out of ${resort.name}`, `Thank you for staying in ${await townName(ctx, stay.tenantId)}! You can now review your stay.`);
      return result("completed", "Checked out. The stay is completed.");
    }

    if (pass.kind === "food") {
      const me = await requirePermission(ctx, "restaurant:manage_listing");
      const order = await ctx.db.get("restaurantOrders", pass.bookingId as Id<"restaurantOrders">);
      // The order's own restaurant, owned by the scanner (an owner may have more than one).
      const restaurant = order ? await ctx.db.get("restaurants", order.restaurantId) : null;
      if (!restaurant || !order || restaurant.ownerId !== me._id) throw new ConvexError({ code: "check_in_not_found" });
      if (order.status === "served") return result("waiting", `Order ${order.code} is already served.`);
      // The QR shows from payment, but the restaurant scans only an order it accepted.
      if (!scannable(passFacts("food", order))) throw new ConvexError({ code: "check_in_not_open", status: order.status });
      if (order.checkedInAt === undefined) {
        // The order's day, or the night after (a late dinner runs past midnight).
        if (!canCheckInOn(today, order.date, addDays(order.date, 1))) throw new ConvexError({ code: "check_in_wrong_day", from: order.date, through: addDays(order.date, 1) });
        await ctx.db.patch("restaurantOrders", order._id, { checkedInAt: now });
        await recordScan(ctx, pass, me._id, now, "arrival", "order.check_in");
      }
      // Ready: this scan is the hand-over, so the order is served and the meal is released to the restaurant.
      if (order.status !== "ready") return result(order.checkedInAt === undefined ? "checked_in" : "waiting", `Order ${order.code}: the customer is here. Scan again when the order is ready.`);
      await closeOrder(ctx, { ...order, checkedInAt: order.checkedInAt ?? now }, restaurant, "served", { byScan: true });
      await recordScan(ctx, pass, me._id, now, "end", "order.served_by_scan");
      return result("completed", `Order ${order.code} served.`);
    }

    const { me, guide } = await ownGuide(ctx);
    const tour = await ctx.db.get("guideBookings", pass.bookingId as Id<"guideBookings">);
    if (!tour || tour.guideId !== guide._id) throw new ConvexError({ code: "check_in_not_found" });
    if (tour.status === "completed") return result("waiting", "This tour is already completed.");
    // It ends with the day (guides.tourEnded), so there is no end scan on the day itself.
    const wholeDay = tour.request.kind === "fullDay";
    if (tour.checkedInAt === undefined) {
      if (!scannable(passFacts("tour", tour))) throw new ConvexError({ code: "check_in_not_open", status: tour.status });
      if (!canCheckInOn(today, tour.date)) throw new ConvexError({ code: "check_in_wrong_day", from: tour.date, through: tour.date });
      await ctx.db.patch("guideBookings", tour._id, { checkedInAt: now });
      await recordScan(ctx, pass, me._id, now, "arrival", "guide_booking.check_in");
      await notifyBooking(ctx, tour.tenantId, tour.touristId, "Your tour has started", `Have a great day exploring ${await townName(ctx, tour.tenantId)}!${wholeDay ? "" : " Show the same QR at the end of the tour."}`);
      return result("checked_in", `Tour started (${tour.startTime}). ${wholeDay ? "It is a whole-day tour: mark it done tomorrow." : "Scan again at the end of the tour."}`);
    }
    if (!tourEnded(tour)) return result("waiting", wholeDay ? "The tour has started. It is a whole-day tour: mark it done tomorrow." : "The tour has started. Scan again when its time is over to complete it.");
    await finishTour(ctx, guide, tour, { byScan: true });
    await recordScan(ctx, pass, me._id, now, "end", "guide_booking.finish");
    return result("completed", "Tour completed.");
  },
});

async function recordScan(ctx: MutationCtx, pass: Doc<"checkIns">, by: Id<"profiles">, at: number, which: "arrival" | "end", action: string) {
  await ctx.db.patch("checkIns", pass._id, which === "arrival" ? { scannedAt: at, scannedBy: by } : { finishedAt: at, finishedBy: by });
  const entity = bookingTable(pass.kind);
  await audit(ctx, { tenantId: pass.tenantId, actorId: by, action, entity, entityId: pass.bookingId });
}

// ───────────────────────── stays never scanned in (decided 2026-12-20) ─────────────────────────

/** A stay of the town, in the terms of core's unscannedStay. */
const isUnscanned = (stay: Doc<"resortBookings">, today: string) => unscannedStay({
  status: stay.status, kadaoGuest: stay.touristId !== undefined, paid: stay.chargeId !== undefined, completed: stay.completedAt !== undefined,
  checkedIn: stay.checkedInAt !== undefined, checkIn: stay.checkIn, checkOut: stay.checkOut,
}, today);

/** Over stays of the town that were never scanned in, oldest first. `today` = tenant-local date (queries cannot read the clock). */
export async function unscannedStays(ctx: QueryCtx, tenantId: Id<"tenants">, today: string) {
  const rows = ctx.db.query("resortBookings")
    .withIndex("by_tenant_status_completed_checkedIn_checkOut", (q) => q.eq("tenantId", tenantId).eq("status", "confirmed")
      .eq("completedAt", undefined).eq("checkedInAt", undefined).gte("checkOut", CHECK_IN_QR_FROM).lt("checkOut", today));
  const stays: Doc<"resortBookings">[] = [];
  for await (const stay of rows) {
    if (isUnscanned(stay, today)) stays.push(stay);
    if (stays.length === 200) break;
  }
  return stays;
}

/** Admin list: stays never scanned in, with the guest and place to call, and how often the place missed a scan. */
export const unscannedQueue = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const stays = await unscannedStays(ctx, me.tenantId, today);
    return await Promise.all(stays.map(async (s) => {
      const [resort, guest] = await Promise.all([ctx.db.get("resorts", s.resortId), s.touristId ? ctx.db.get("profiles", s.touristId) : null]);
      const owner = resort?.ownerId ? await ctx.db.get("profiles", resort.ownerId) : null;
      const charge = s.chargeId ? await ctx.db.get("gatewayCharges", s.chargeId) : null;
      return {
        _id: s._id, checkIn: s.checkIn, checkOut: s.checkOut, guests: s.guests ?? null,
        guest: { name: guest?.name ?? "Deleted account", phone: guest?.phone ?? null },
        place: { name: resort?.name ?? "Stay", phone: owner?.phone ?? null, missedScans: resort?.missedCheckInScans ?? 0 },
        deposit: charge?.businessShare ?? null,
      };
    }));
  },
});

/**
 * The guest confirmed the stay (or did not answer): the admin completes it so the place is paid. Counted against the
 * place, which is reminded to scan, and warned once it keeps missing.
 */
export const completeUnscannedStay = mutation({
  args: { resortBookingId: v.id("resortBookings"), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const stay = await ctx.db.get("resortBookings", args.resortBookingId);
    requireInTown(stay, me, "request_not_found");
    if (stay.touristId === me._id) throw new ConvexError({ code: "own_payment" });
    if (!isUnscanned(stay, localDate(Date.now()))) throw new ConvexError({ code: "not_an_unscanned_stay" });
    const note = args.note.trim();
    if (note.length < 3 || note.length > 500) throw new ConvexError({ code: "invalid_decision_note" });
    const resort = await ctx.db.get("resorts", stay.resortId);
    if (resort?.ownerId === me._id) throw new ConvexError({ code: "own_payment" });
    await finishStay(ctx, stay, { byScan: false, byAdmin: true });
    const missed = (resort?.missedCheckInScans ?? 0) + 1;
    if (resort) await ctx.db.patch("resorts", resort._id, { missedCheckInScans: missed });
    const when = dayRange(stay.checkIn, stay.checkOut);
    await notifyBooking(ctx, stay.tenantId, resort?.ownerId ?? null, missed >= MISSED_SCAN_WARNING ? "Warning: scan every Kadao guest" : "Stay completed by Kadao",
      `Kadao completed the stay ${when} after checking with the guest; the deposit is released to you. It was never scanned in: scan each guest's check-in QR when they arrive.`
      + (missed >= MISSED_SCAN_WARNING ? ` That makes ${missed} stays you did not scan. Places that keep skipping scans may be paused.` : ""));
    await notifyBooking(ctx, stay.tenantId, stay.touristId!, "Stay completed", `Your stay ${when} is completed. You can now review it.`);
    await audit(ctx, { tenantId: stay.tenantId, actorId: me._id, action: "stay.completed_by_admin", entity: "resortBookings", entityId: stay._id, detail: note });
    return null;
  },
});

// ───────────────────────── tours never scanned in (decided 2026-12-23) ─────────────────────────

const isUnscannedTour = (b: Doc<"guideBookings">, today: string) =>
  unscannedTour({ status: b.status, needsPayment: !!b.fee, paid: !!b.chargeId, checkedIn: b.checkedInAt !== undefined, date: b.date }, today);

/** Guided tours of the town whose day passed without a scan, oldest first. `today` = tenant-local date. */
export async function unscannedTours(ctx: QueryCtx, tenantId: Id<"tenants">, today: string) {
  const rows = await ctx.db.query("guideBookings")
    .withIndex("by_tenantId_and_status_and_checkedInAt_and_date", (q) => q.eq("tenantId", tenantId).eq("status", "accepted")
      .eq("checkedInAt", undefined).gte("date", CHECK_IN_QR_FROM).lt("date", today)).take(200);
  return rows.filter((b) => isUnscannedTour(b, today));
}

/** Admin list: tours never scanned in, with the tourist and guide to call. */
export const unscannedTourQueue = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    return await Promise.all((await unscannedTours(ctx, me.tenantId, today)).map(async (b) => {
      const [guide, tourist] = await Promise.all([ctx.db.get("guides", b.guideId), ctx.db.get("profiles", b.touristId)]);
      const person = guide ? await ctx.db.get("profiles", guide.profileId) : null;
      return {
        _id: b._id, date: b.date, startTime: b.startTime, groupSize: b.groupSize, feePaid: b.chargeId ? b.fee ?? 0 : 0,
        tourist: { name: tourist?.name ?? "Deleted account", phone: tourist?.phone ?? null },
        guide: { name: person?.name ?? "Guide", phone: person?.phone ?? null, missedScans: guide?.missedCheckInScans ?? 0 },
      };
    }));
  },
});

/**
 * The admin asked both what happened to a tour nobody scanned: it took place (completed, counted as a missed scan), the
 * guide did not come (cancelled, any fee goes back, a strike), or the tourist did not come (cancelled as a late cancel).
 */
export const closeUnscannedTour = mutation({
  args: { guideBookingId: v.id("guideBookings"), outcome: v.union(v.literal("happened"), v.literal("guide_absent"), v.literal("tourist_absent")), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const b = await ctx.db.get("guideBookings", args.guideBookingId);
    requireInTown(b, me, "request_not_found");
    const guide = await ctx.db.get("guides", b.guideId);
    if (!guide) throw new ConvexError({ code: "guide_not_found" });
    if (b.touristId === me._id || guide.profileId === me._id) throw new ConvexError({ code: "own_payment" });
    if (!isUnscannedTour(b, localDate(Date.now()))) throw new ConvexError({ code: "not_an_unscanned_tour" });
    const note = args.note.trim();
    if (note.length < 3 || note.length > 500) throw new ConvexError({ code: "invalid_decision_note" });
    const day = dayText(b.date);
    if (args.outcome === "happened") {
      await finishTour(ctx, guide, b, { byScan: false, byAdmin: true });
      const missed = (guide.missedCheckInScans ?? 0) + 1;
      await ctx.db.patch("guides", guide._id, { missedCheckInScans: missed });
      await notifyBooking(ctx, b.tenantId, guide.profileId, missed >= MISSED_SCAN_WARNING ? "Warning: scan every tourist" : "Tour completed by Kadao",
        `Kadao completed your tour on ${day} after asking the tourist. It was never scanned in: scan the tourist's QR when you meet.`
        + (missed >= MISSED_SCAN_WARNING ? ` That makes ${missed} tours you did not scan. Guides who keep skipping scans may be paused.` : ""));
    } else if (args.outcome === "guide_absent") {
      const money = await settleOnCancel(ctx, b, "guide");
      await ctx.db.patch("guideBookings", b._id, { status: "cancelled", closed: { by: "partner", reason: "The guide did not come." } });
      const name = (await ctx.db.get("profiles", guide.profileId))?.name ?? "Your guide";
      await partnerLetDown(ctx, { tenantId: b.tenantId, partner: { kind: "guide", id: guide._id }, name, type: "cancelled", table: "guideBookings", booking: b._id, log: { actorId: me._id, action: "guide_booking.closed_unscanned_guide_absent", detail: note }, notices: [
        { to: b.touristId, title: "Tour closed: the guide did not come", body: `We are sorry ${name} did not come on ${day}.${money}` },
        { to: guide.profileId, title: "Tour closed: you did not come", body: `Kadao closed your tour on ${day} as missed. It counts on your record. Contact Kadao support if this is wrong.` },
      ] });
    } else {
      const money = await settleOnCancel(ctx, b, "tourist");
      await ctx.db.patch("guideBookings", b._id, { status: "cancelled" });
      await notifyBooking(ctx, b.tenantId, b.touristId, "Tour closed: you did not come", `Kadao closed your tour on ${day} because you did not meet the guide.${money} Contact Kadao support if this is wrong.`);
      await notifyBooking(ctx, b.tenantId, guide.profileId, "Tour closed: the tourist did not come", `Kadao closed your tour on ${day}. It does not count on your record.`);
    }
    // The guide who did not come is in the log already (partnerLetDown).
    if (args.outcome !== "guide_absent") await audit(ctx, { tenantId: b.tenantId, actorId: me._id, action: `guide_booking.closed_unscanned_${args.outcome}`, entity: "guideBookings", entityId: b._id, detail: note });
    return null;
  },
});
