import { formatPeso } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { earnedAt, owedForTrip } from "./driverSettlements";
import { requirePermission } from "./lib/auth";
import { pilotMetrics } from "./lgu";
import { rateCardFor } from "./rideRates";
import { REPORT_CATEGORIES } from "./safety";

/**
 * Weekly pilot report (P1-18, R-14): one pay week (Monday to Sunday, Manila) against the Gate 1
 * targets in docs/roadmap/roadmap.md. For the admin's weekly review and the LGU meeting.
 */

const LIMIT = 5000;
const MANILA = "+08:00";

/** Gate 1 targets (roadmap.md). Earnings are compared with the drivers' own baseline outside Kadao. */
export const GATE1 = { acceptancePct: 80, completionPct: 85, rating: 4.3, rebookPct: 15, substantiatedComplaints: 2 } as const;

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const isMonday = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).getUTCDay() === 1;

/**
 * When a paid trip ended, or null if it has not ended or was never paid (an abandoned checkout is not a
 * cancelled trip). A cancelled trip ended when its money was given back.
 */
async function endedAt(ctx: QueryCtx, b: Doc<"bookings">): Promise<number | null> {
  if (b.status === "completed" || b.status === "no_show") return earnedAt(b);
  if (b.status !== "cancelled") return null;
  if (b.lateCancel) return b.lateCancel.at;
  const payment = await paidPayment(ctx, b._id);
  return payment ? payment.refund?.at ?? b._creationTime : null;
}

const paidPayment = (ctx: QueryCtx, bookingId: Id<"bookings">) =>
  ctx.db.query("payments").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).filter((q) => q.eq(q.field("status"), "paid")).first();

export const weekly = query({
  args: { weekStart: v.string() },
  handler: async (ctx, { weekStart }) => {
    const me = await requirePermission(ctx, "verification:manage");
    if (!isMonday(weekStart)) throw new ConvexError({ code: "invalid_date" });
    const from = Date.parse(`${weekStart}T00:00:00${MANILA}`);
    const to = Date.parse(`${addDays(weekStart, 7)}T00:00:00${MANILA}`);
    const tenantId = me.tenantId;

    // Trips count in the week they ended, so look back as far as rides can be booked ahead (a rate card setting).
    const lookBack = Math.max(21, (await rateCardFor(ctx, tenantId)).card.bookAheadDays + 7) * 86_400_000;
    const [recent, offers, reports, sos, settlements, reviews] = await Promise.all([
      ctx.db.query("bookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", from - lookBack).lt("_creationTime", to)).take(LIMIT),
      ctx.db.query("offers").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", from).lt("_creationTime", to)).take(LIMIT),
      ctx.db.query("reports").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", from).lt("_creationTime", to)).take(LIMIT),
      ctx.db.query("sosEvents").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", from).lt("_creationTime", to)).take(LIMIT),
      ctx.db.query("driverSettlements").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", from).lt("_creationTime", to)).take(LIMIT),
      ctx.db.query("reviews").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", from).lt("_creationTime", to)).take(LIMIT),
    ]);
    const thisWeek = (at: number) => at >= from && at < to;
    const booked: Doc<"bookings">[] = [];
    const finished: Doc<"bookings">[] = [];
    for (const b of recent) {
      const ended = await endedAt(ctx, b);
      const paid = b.status === "cancelled" ? ended !== null : b.status !== "pending_payment";
      if (paid && thisWeek(b._creationTime)) booked.push(b);
      if (ended !== null && thisWeek(ended)) finished.push(b);
    }
    const count = (status: Doc<"bookings">["status"]) => finished.filter((b) => b.status === status).length;
    const rides = { booked: booked.filter((b) => b.kind === "ride").length, tours: booked.filter((b) => b.kind === "tour").length, completed: count("completed"), cancelled: count("cancelled"), noShow: count("no_show") };
    const metrics = pilotMetrics(offers, finished, reviews);

    // Came back: booked this week after an earlier trip was completed.
    const riders = [...new Set(booked.map((b) => b.touristId))];
    let returning = 0;
    for (const touristId of riders) {
      const earlier = await ctx.db.query("bookings").withIndex("by_touristId_and_status", (q) => q.eq("touristId", touristId).eq("status", "completed").lt("_creationTime", from)).first();
      if (earlier) returning++;
    }
    const rebookPct = riders.length ? Math.round((returning / riders.length) * 100) : null;

    // Driver earnings for trips finished this week.
    const byDriver = new Map<string, number>();
    for (const b of finished) if (b.driverId && owedForTrip(b) > 0) byDriver.set(b.driverId, (byDriver.get(b.driverId) ?? 0) + owedForTrip(b));
    const earned = [...byDriver.values()].reduce((s, x) => s + x, 0);
    // As on the Sales page: Kadao's share of completed and no-show trips, and what it keeps of a late cancellation.
    const kadaoRevenue = finished.reduce((s, b) => s + (b.status === "cancelled" ? b.lateCancel?.kadaoKeeps ?? 0 : b.quote.platformShare), 0);

    const complaints = Object.entries(REPORT_CATEGORIES).map(([id, c]) => ({ category: id, label: c.label, serious: c.serious, count: reports.filter((r) => r.category === id).length })).filter((c) => c.count > 0);
    const openSerious = await ctx.db.query("reports").withIndex("by_tenantId_and_status_and_serious", (q) => q.eq("tenantId", tenantId).eq("status", "open").eq("serious", true)).take(100);

    const check = (value: number | null, target: number, higherIsBetter = true) => value === null ? "no_data" as const : (higherIsBetter ? value >= target : value <= target) ? "met" as const : "missed" as const;
    // A lost item is a request for help, not a complaint about the driver.
    const confirmedComplaints = reports.filter((r) => r.confirmed && r.category !== "lost_item").length;
    return {
      weekStart, weekEnd: addDays(weekStart, 6),
      rides, kadaoRevenue,
      gate1: [
        { id: "acceptance", label: "Offers accepted within the window", value: metrics.acceptedInWindowPct, unit: "%", target: `≥ ${GATE1.acceptancePct}%`, result: check(metrics.acceptedInWindowPct, GATE1.acceptancePct), detail: `${metrics.offersAnswered} offers answered or timed out` },
        { id: "completion", label: "Completed trips", value: metrics.completionPct, unit: "%", target: `≥ ${GATE1.completionPct}%`, result: check(metrics.completionPct, GATE1.completionPct), detail: `${rides.completed} completed, ${rides.cancelled} cancelled, ${rides.noShow} no-show` },
        { id: "rating", label: "Tourist rating", value: metrics.averageRating, unit: "/ 5", target: `≥ ${GATE1.rating}`, result: check(metrics.averageRating, GATE1.rating), detail: `${metrics.ratings} ratings` },
        { id: "rebook", label: "Tourists who came back", value: rebookPct, unit: "%", target: `≥ ${GATE1.rebookPct}%`, result: check(rebookPct, GATE1.rebookPct), detail: `${returning} of ${riders.length} tourists had completed a trip before` },
        { id: "complaints", label: "Complaints confirmed by admins", value: confirmedComplaints, unit: "", target: `≤ ${GATE1.substantiatedComplaints}`, result: check(confirmedComplaints, GATE1.substantiatedComplaints, false), detail: `${reports.length} reports filed this week` },
        { id: "incidents", label: "Serious incidents still open", value: openSerious.length, unit: "", target: "0", result: check(openSerious.length, 0, false), detail: `${sos.length} SOS this week` },
      ],
      drivers: {
        active: byDriver.size, earned, perDriver: byDriver.size ? Math.round(earned / byDriver.size) : 0,
        paidThisWeek: settlements.reduce((s, x) => s + x.amount, 0),
        note: `Compare ${formatPeso(byDriver.size ? Math.round(earned / byDriver.size) : 0)} per active driver with their usual week before Kadao (Gate 1: no driver worse off).`,
      },
      complaints, sos: sos.length,
      truncated: [recent, offers, reports, sos, settlements, reviews].some((rows) => rows.length === LIMIT),
    };
  },
});
