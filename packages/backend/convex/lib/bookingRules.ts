import { TRIP_QR_SECRET_LENGTH } from "@kadao/core";
import { CHARTER_DUE_MS } from "@kadao/core";
import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { notify } from "./booking";
import { manualPaymentWaiting } from "./manualPayment";
import { offerNext, scheduleDispatchDeadline } from "./dispatch";
import { DAY_MS, localDate } from "./time";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Random characters from CODE_CHARS, from the platform's secure random source. */
export function randomCodeChars(length: number) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  // 256 is a multiple of 32, so every character is equally likely.
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

/** The town's short code on trip codes: "BLN" for Bolinao, otherwise the first three letters of the slug. */
export function tripCodePrefix(slug: string) {
  if (slug === "bolinao") return "BLN";
  return (slug.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase() || "KDO").padEnd(3, "X");
}

/** The hidden secret of a ride QR (core tripRun.ts): never shown as text, so only a scan of the passenger's QR carries it. */
export function newTripSecret() {
  const bytes = new Uint8Array(TRIP_QR_SECRET_LENGTH / 2);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Trip codes must be unique: drivers verify them offline. Retries, then lengthens the code. */
export async function uniqueTripCode(ctx: QueryCtx, tenantId: Id<"tenants">): Promise<string> {
  const tenant = await ctx.db.get("tenants", tenantId);
  const prefix = tripCodePrefix(tenant?.slug ?? "");
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = `${prefix}-${randomCodeChars(4)}`;
    const taken = await ctx.db
      .query("bookings")
      .withIndex("by_tripCode", (q) => q.eq("tripCode", code))
      .first();
    if (!taken) return code;
  }
  return `${prefix}-${randomCodeChars(4)}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

/**
 * An unpaid booking can be paid until `payWithinMinutes` after its pickup time ("now" rides: after
 * booking). A booked charter must be paid while there is still time to find its driver: until an hour
 * before pickup (or, with a very short lead time, `payWithinMinutes` after booking). Unpaid bookings per tourist are capped (anti-spam; they never reach drivers). Both are
 * tenant settings (queue.payWithinMinutes, maxUnpaidBookings).
 */
export function unpaidExpiresAt(booking: Doc<"bookings">, payWithinMinutes: number) {
  if (booking.charter && booking.pickupAt !== undefined) {
    return Math.min(booking.pickupAt, Math.max(booking.pickupAt - CHARTER_DUE_MS, booking._creationTime + payWithinMinutes * 60_000));
  }
  return (booking.pickupAt ?? booking._creationTime) + payWithinMinutes * 60_000;
}

/**
 * A QR payment sent in time but confirmed so late that the trip makes no sense any more: a booked
 * charter after its pickup time, another trip an hour after it could last be paid.
 */
export function confirmedTooLate(booking: Doc<"bookings">, payWithinMinutes: number, now: number) {
  return now >= (booking.charter && booking.pickupAt !== undefined ? booking.pickupAt : unpaidExpiresAt(booking, payWithinMinutes) + 3_600_000);
}

export async function assertUnpaidLimit(ctx: MutationCtx, touristId: Id<"profiles">, queue: { payWithinMinutes: number; maxUnpaidBookings: number }) {
  const unpaid = await ctx.db.query("bookings")
    .withIndex("by_touristId_and_status", (q) => q.eq("touristId", touristId).eq("status", "pending_payment"))
    .take(queue.maxUnpaidBookings + 20);
  const now = Date.now();
  const expired = [];
  for (const booking of unpaid) {
    // A QR payment waiting for the admin keeps the booking alive (it was paid in time).
    if (unpaidExpiresAt(booking, queue.payWithinMinutes) <= now && !(await manualPaymentWaiting(ctx, booking._id))) expired.push(booking);
  }
  if (unpaid.length - expired.length >= queue.maxUnpaidBookings) throw new ConvexError({ code: "too_many_unpaid" });
  for (const booking of expired) await ctx.db.patch("bookings", booking._id, { status: "cancelled" });
}

/** Pilot: same-day or next-day pickups only (advance booking is Phase 2). Returns the pickup's local day. */
export function pickupDayFor(pickupAt: number, now: number): string {
  if (!Number.isSafeInteger(pickupAt) || pickupAt < now || pickupAt >= now + 2 * DAY_MS) {
    throw new ConvexError({ code: "advance_booking_unavailable" });
  }
  const day = localDate(pickupAt);
  if (day !== localDate(now) && day !== localDate(now + DAY_MS)) throw new ConvexError({ code: "advance_booking_unavailable" });
  return day;
}

export function cleanPickup(pickup: string): string {
  const trimmed = pickup.trim();
  if (trimmed.length === 0 || pickup.length > 120) throw new ConvexError({ code: "invalid_pickup" });
  return trimmed;
}

/**
 * The town's dispatch area: the record bookings and the online-driver rotation hang off. Private
 * charters (2026-12-07) need no physical terminal, so it is created on first use instead of being a
 * setup step: drivers go online from the app and bookings attach to it.
 */
export async function dispatchAreaFor(ctx: MutationCtx, tenantId: Id<"tenants">) {
  let area = await ctx.db.query("terminals").withIndex("by_tenantId", (x) => x.eq("tenantId", tenantId)).first();
  if (!area) {
    const tenant = await ctx.db.get("tenants", tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const id = await ctx.db.insert("terminals", { tenantId, name: `${tenant.name} town center`, code: `AREA-${randomCodeChars(6)}` });
    area = (await ctx.db.get("terminals", id))!;
  }
  for (const rotation of ["ride", "tour"] as const) {
    const queue = await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) => q.eq("terminalId", area._id).eq("rotation", rotation)).first();
    if (!queue) await ctx.db.insert("queues", { tenantId, terminalId: area._id, rotation, line: [], skipsUsed: {}, skipsDate: "" });
  }
  return area;
}

/** Tell the tourist and offer the booking to the next driver in its rotation. */
export async function startDispatch(ctx: MutationCtx, booking: Doc<"bookings">) {
  await scheduleDispatchDeadline(ctx, booking._id);
  await notify(
    ctx,
    booking,
    "Finding your driver",
    booking.kind === "tour"
      ? "Your service fee is paid. We're offering your tour to drivers now."
      : booking.charter && booking.pickupAt !== undefined
        ? "Your ride is paid. We're asking drivers now and will tell you who is driving you."
        : "Your booking fee is paid. We're offering your ride to drivers now.",
  );
  await offerNext(ctx, booking._id);
}
