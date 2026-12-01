import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { notify } from "./booking";
import { offerNext, scheduleDispatchDeadline } from "./dispatch";
import { DAY_MS, localDate } from "./time";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = () => "BLN-" + Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");

/** Trip codes must be unique: drivers verify them offline. Retries, then lengthens the code. */
export async function uniqueTripCode(ctx: QueryCtx): Promise<string> {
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

/**
 * An unpaid booking can be paid until `payWithinMinutes` after its pickup time ("now" rides: after
 * booking). Unpaid bookings per tourist are capped (anti-spam; they never reach drivers). Both are
 * tenant settings (queue.payWithinMinutes, maxUnpaidBookings).
 */
export function unpaidExpiresAt(booking: Doc<"bookings">, payWithinMinutes: number) {
  return (booking.pickupAt ?? booking._creationTime) + payWithinMinutes * 60_000;
}

export async function assertUnpaidLimit(ctx: MutationCtx, touristId: Id<"profiles">, queue: { payWithinMinutes: number; maxUnpaidBookings: number }) {
  const unpaid = await ctx.db.query("bookings")
    .withIndex("by_touristId_and_status", (q) => q.eq("touristId", touristId).eq("status", "pending_payment"))
    .take(queue.maxUnpaidBookings + 20);
  const now = Date.now();
  const expired = unpaid.filter((booking) => unpaidExpiresAt(booking, queue.payWithinMinutes) <= now);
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

export async function terminalForTenant(ctx: QueryCtx, tenantId: Id<"tenants">) {
  const terminal = await ctx.db
    .query("terminals")
    .withIndex("by_tenantId", (x) => x.eq("tenantId", tenantId))
    .first();
  if (!terminal) throw new ConvexError({ code: "no_terminal" });
  return terminal;
}

/** Tell the tourist and offer the booking to the next driver in its rotation. */
export async function startDispatch(ctx: MutationCtx, booking: Doc<"bookings">) {
  await scheduleDispatchDeadline(ctx, booking._id);
  await notify(
    ctx,
    booking,
    "Finding your driver",
    booking.kind === "tour"
      ? "Your service fee is paid. We're offering your tour to the next TODA driver in the tour line."
      : "Your booking fee is paid. We're offering your ride to the next TODA driver in line.",
  );
  await offerNext(ctx, booking._id);
}
