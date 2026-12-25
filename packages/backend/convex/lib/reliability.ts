import { CANCEL_REASON, driverCancelsNeedReview, OPS_DEFAULTS, partnerNeedsReview, type PartnerStrikeType } from "@kadao/core";

import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { notifyActiveRoles } from "./notify";
import { notifyBooking } from "./notifications";
import { audit } from "./audit";
import { configToday, operationsVersionInForce } from "./tenant";
import { localDate } from "./time";

type Partner = Doc<"partnerStrikes">["partner"];
const DAY = 86_400_000;
const PAGE = { resort: "Resorts", restaurant: "Restaurants", guide: "Guides" } as const;

/**
 * The town's partner thresholds (settings group `partners`). Before the town's first settings are published, the
 * defaults: the admin lists of resorts, restaurants and guides must still open (they broke on production without them).
 */
export async function partnerThresholds(ctx: QueryCtx, tenantId: Id<"tenants">) {
  if (!(await operationsVersionInForce(ctx, tenantId, localDate(Date.now())))) return OPS_DEFAULTS.partners;
  return (await configToday(ctx, tenantId)).partners;
}

/** Strikes in the town's window (excused ones do not count), for the admin pages and the alert. */
export async function recentStrikes(ctx: QueryCtx, partnerId: Partner["id"], days: number, now = Date.now()) {
  const rows = await ctx.db.query("partnerStrikes")
    .withIndex("by_partnerId_and_occurredAt", (q) => q.eq("partner.id", partnerId).gte("occurredAt", now - days * DAY))
    .take(50);
  return rows.filter((r) => !r.excused).length;
}

/** What the admin pages show for a partner: strikes in the window, and whether they reached the review threshold. */
export async function strikeSummary(ctx: QueryCtx, tenantId: Id<"tenants">, partnerId: Partner["id"]) {
  const { alertStrikes, alertDays } = await partnerThresholds(ctx, tenantId);
  const count = await recentStrikes(ctx, partnerId, alertDays);
  return { recentStrikes: count, strikesToReview: partnerNeedsReview(count, alertStrikes), strikeDays: alertDays };
}

/** Records a strike; from the threshold on, every new one alerts the admins to review the partner. */
async function recordPartnerStrike(ctx: MutationCtx, tenantId: Id<"tenants">, partner: Partner, name: string, type: PartnerStrikeType, booking: string) {
  const now = Date.now();
  await ctx.db.insert("partnerStrikes", { tenantId, partner, type, booking, occurredAt: now });
  const { alertStrikes, alertDays } = await partnerThresholds(ctx, tenantId);
  const strikes = await recentStrikes(ctx, partner.id, alertDays, now);
  if (!partnerNeedsReview(strikes, alertStrikes)) return;
  await notifyActiveRoles(ctx, tenantId, ["admin", "super_admin"], "Partner to review",
    `${name} cancelled or did not answer ${strikes} bookings in the last ${alertDays} days. Review them in ${PAGE[partner.kind]}.`);
}

/** The reason a partner gives for cancelling, checked the same way for every kind of booking. */
export function cancelReason(text: string) {
  const reason = text.trim();
  if (reason.length < CANCEL_REASON.min || reason.length > CANCEL_REASON.max) throw new ConvexError({ code: "invalid_cancel_reason" });
  return reason;
}

/** The booking kinds a partner can let down, and what the activity log calls each case. */
const LOG_ACTIONS = {
  resortBookings: { cancelled: "stay.cancelled_by_place", no_answer: "stay.not_answered" },
  guideBookings: { cancelled: "guide_booking.cancelled_by_guide", no_answer: "guide_booking.not_answered" },
  restaurantEvents: { cancelled: "restaurant_event.cancelled_by_place", no_answer: "restaurant_event.not_answered" },
  restaurantOrders: { cancelled: "restaurant_order.cancelled_by_restaurant", no_answer: "restaurant_order.not_answered", not_fulfilled: "restaurant_order.not_fulfilled" },
} as const satisfies Record<string, Partial<Record<PartnerStrikeType, string>>>;
type LetDownCase = { [K in keyof typeof LOG_ACTIONS]: { booking: Id<K>; table: K; type: keyof (typeof LOG_ACTIONS)[K] } }[keyof typeof LOG_ACTIONS];

type Notice = { to: Id<"profiles"> | null | undefined; title: string; body: string };

/**
 * A partner let a customer down (cancelled after accepting, did not answer, did not prepare a paid order): the people
 * concerned are told, the partner gets a strike and the activity log a line, together, so no path does one and forgets
 * the others (2026-12-11, log since 2026-12-25). `log.actorId` null: Kadao closed it by itself. `log.action` replaces
 * the usual name when an admin decided it.
 */
export async function partnerLetDown(ctx: MutationCtx, l: LetDownCase & {
  tenantId: Id<"tenants">; partner: Partner; name: string; notices: Notice[];
  log: { actorId: Id<"profiles"> | null; detail?: string; action?: string };
}) {
  for (const n of l.notices) if (n.to) await notifyBooking(ctx, l.tenantId, n.to, n.title, n.body);
  await recordPartnerStrike(ctx, l.tenantId, l.partner, l.name, l.type, `${l.table}:${l.booking}`);
  const actions: Partial<Record<PartnerStrikeType, string>> = LOG_ACTIONS[l.table];
  await audit(ctx, { tenantId: l.tenantId, actorId: l.log.actorId, action: l.log.action ?? actions[l.type]!, entity: l.table, entityId: l.booking, detail: l.log.detail });
}

/**
 * P1-10: a trip the driver let down (gave back, or never arrived for) is recorded against them.
 * Reaching the threshold within the window (queue.driverAlert*) alerts the admins, who decide on a suspension.
 * Drivers' strikes are trip events; partners' are partnerStrikes rows. Both are checked here.
 */
export async function recordDriverStrike(ctx: MutationCtx, booking: Doc<"bookings">, driver: Doc<"drivers">, type: "driver_cancelled" | "driver_late", actorId: Id<"profiles">) {
  const now = Date.now();
  await ctx.db.insert("tripEvents", {
    tenantId: booking.tenantId, bookingId: booking._id, driverId: driver._id, clientEventId: `${type}:${booking._id}:${now}`,
    type, occurredAt: now, minutes: null,
  });
  await audit(ctx, { tenantId: booking.tenantId, actorId, action: `trip.${type}`, entity: "bookings", entityId: booking._id });
  const { queue } = await configToday(ctx, booking.tenantId);
  const since = now - queue.driverAlertDays * DAY;
  let strikes = 0;
  for (const t of ["driver_cancelled", "driver_late"] as const) {
    strikes += (await ctx.db.query("tripEvents").withIndex("by_tenantId_and_driverId_and_type_and_occurredAt", (q) =>
      q.eq("tenantId", booking.tenantId).eq("driverId", driver._id).eq("type", t).gte("occurredAt", since)).take(50)).length;
  }
  if (!driverCancelsNeedReview(strikes, queue.driverAlertStrikes)) return;
  const profile = await ctx.db.get("profiles", driver.profileId);
  const body = `${profile?.name ?? "A driver"} (${driver.plate}) cancelled or missed ${strikes} accepted trips in the last ${queue.driverAlertDays} days. Look at them on the Drivers page.`;
  await notifyActiveRoles(ctx, booking.tenantId, ["admin", "super_admin"], "Driver cancels to review", body);
}
