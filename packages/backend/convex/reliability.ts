import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { loadBusiness } from "./lib/payoutAccount";
import { partnerThresholds } from "./lib/reliability";

const DAY = 86_400_000;
const TYPE_LABEL = { cancelled: "Cancelled after accepting", no_answer: "Did not answer in time", not_fulfilled: "Paid order not prepared" } as const;
const BOOKING_LABEL: Record<string, string> = { resortBookings: "Stay", restaurantOrders: "Pre-order", restaurantEvents: "Event", guideBookings: "Guided tour" };

/** A partner's strikes in the review window, newest first, for the admin to check (and excuse). */
export const recent = query({
  args: { partnerId: v.union(v.id("resorts"), v.id("restaurants"), v.id("guides")) },
  handler: async (ctx, { partnerId }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const { alertStrikes, alertDays } = await partnerThresholds(ctx, me.tenantId);
    const rows = await ctx.db.query("partnerStrikes")
      .withIndex("by_partnerId_and_occurredAt", (q) => q.eq("partner.id", partnerId).gte("occurredAt", Date.now() - alertDays * DAY))
      .order("desc").take(50);
    return { alertStrikes, alertDays, strikes: rows.filter((r) => r.tenantId === me.tenantId).map((r) => ({
      _id: r._id, at: r.occurredAt, what: TYPE_LABEL[r.type], booking: BOOKING_LABEL[r.booking.split(":")[0] ?? ""] ?? "Booking",
      excused: r.excused ? { at: r.excused.at, reason: r.excused.reason } : null,
    })) };
  },
});

/** The partner had a good reason (a storm, an LGU closure): the strike stops counting. Audited; never deleted. */
export const excuse = mutation({
  args: { strikeId: v.id("partnerStrikes"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, { strikeId, reason: raw }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const strike = await ctx.db.get("partnerStrikes", strikeId);
    if (!strike || strike.tenantId !== me.tenantId) throw new ConvexError({ code: "strike_not_found" });
    if (strike.excused) return null;
    const reason = raw.trim();
    if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
    await ctx.db.patch("partnerStrikes", strike._id, { excused: { by: me._id, at: Date.now(), reason } });
    const partner = await loadBusiness(ctx, strike.partner);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "partner_strike.excused", entity: "partnerStrikes", entityId: strike._id, detail: `${partner?.name ?? "Partner"}: ${reason}` });
    return null;
  },
});
