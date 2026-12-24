import { DISPUTE_CATEGORIES } from "./safety";
import { unscannedStays, unscannedTours } from "./checkIns";
import { guideCertified, verificationTier } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { query } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { DAY_MS, localDate } from "./lib/time";

const LIMIT = 1000;
const statusCounts = () => ({ pending: 0, approved: 0, suspended: 0, rejected: 0 });
const percent = (count: number, total: number) => total ? Math.round(count / total * 100) : null;

export const summary = query({
  args: { days: v.union(v.literal(7), v.literal(30)), onDate: v.string() },
  handler: async (ctx, { days, onDate }) => {
    const { tenantId } = await requirePermission(ctx, "verification:manage");
    const today = Date.parse(`${onDate}T00:00:00+08:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate) || !Number.isFinite(today) || localDate(today) !== onDate) {
      throw new ConvexError({ code: "invalid_date" });
    }
    const start = today - (days - 1) * DAY_MS;
    const end = today + DAY_MS;
    const phases = ["pending", "approved", "suspended", "rejected"] as const;
    const [bookings, offers, reports, drivers, guides, resorts, resortBookings, guideBookings, reviews, backlog, urgentBacklog] = await Promise.all([
      ctx.db.query("bookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start).lt("_creationTime", end)).order("desc").take(LIMIT + 1),
      ctx.db.query("offers").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start).lt("_creationTime", end)).order("desc").take(LIMIT + 1),
      Promise.all((["open", "resolved"] as const).map((status) => ctx.db.query("reports")
        .withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", status).gte("_creationTime", start).lt("_creationTime", end)).order("desc").take(LIMIT + 1))),
      Promise.all(phases.map((status) => ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", status)).take(LIMIT + 1))),
      Promise.all(phases.map((status) => ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", status)).take(LIMIT + 1))),
      ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(LIMIT + 1),
      ctx.db.query("resortBookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start).lt("_creationTime", end)).order("desc").take(LIMIT + 1),
      ctx.db.query("guideBookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start).lt("_creationTime", end)).order("desc").take(LIMIT + 1),
      ctx.db.query("reviews").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start).lt("_creationTime", end)).order("desc").take(LIMIT + 1),
      ctx.db.query("reports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "open")).order("desc").take(LIMIT + 1),
      ctx.db.query("reports").withIndex("by_tenantId_and_status_and_serious", (q) => q.eq("tenantId", tenantId).eq("status", "open").eq("serious", true)).take(LIMIT + 1),
    ]);

    const trend = Array.from({ length: days }, (_, i) => ({ date: localDate(start + i * DAY_MS), rides: 0, tours: 0 }));
    const byDate = new Map(trend.map((day) => [day.date, day]));
    const trip = { pending_payment: 0, offering: 0, accepted: 0, in_progress: 0, completed: 0, cancelled: 0, no_show: 0 };
    for (const booking of bookings.slice(0, LIMIT)) {
      trip[booking.status]++;
      const day = byDate.get(localDate(booking._creationTime))!;
      day[booking.kind === "ride" ? "rides" : "tours"]++;
    }

    const responses = { accepted: 0, declined: 0, expired: 0, unanswered: 0 };
    for (const offer of offers.slice(0, LIMIT)) responses[offer.response ?? "unanswered"]++;
    const driverStatus = statusCounts();
    const guideStatus = statusCounts();
    phases.forEach((status, index) => {
      driverStatus[status] = Math.min(drivers[index]!.length, LIMIT);
      guideStatus[status] = Math.min(guides[index]!.length, LIMIT);
    });
    const validGuides = guides[1]!.slice(0, LIMIT).filter((guide) => guideCertified(guide, onDate)).length;
    const permit = { verified: 0, pending: 0, unverified: 0 };
    for (const resort of resorts.slice(0, LIMIT)) permit[verificationTier(resort.permit, onDate)]++;

    const resortRequests = { requested: 0, confirmed: 0, declined: 0, inquiry: 0, cancelled: 0 };
    for (const booking of resortBookings.slice(0, LIMIT)) resortRequests[booking.status]++;
    const guideRequests = { requested: 0, accepted: 0, declined: 0, cancelled: 0, completed: 0 };
    for (const booking of guideBookings.slice(0, LIMIT)) guideRequests[booking.status]++;
    const ratingCounts = [5, 4, 3, 2, 1].map((rating) => ({
      rating, count: reviews.slice(0, LIMIT).filter((review) => review.rating === rating).length,
    }));
    const rated = ratingCounts.reduce((sum, row) => sum + row.count, 0);
    const averageRating = rated ? ratingCounts.reduce((sum, row) => sum + row.rating * row.count, 0) / rated : null;

    const [open, resolved] = reports;
    const cancelled = bookings.slice(0, LIMIT).filter((booking) => booking.status === "cancelled");
    const cancellationPayments = await Promise.all(cancelled.map((booking) => ctx.db.query("payments")
      .withIndex("by_bookingId_and_status", (q) => q.eq("bookingId", booking._id).eq("status", "paid")).first()));
    const paidCancelled = cancellationPayments.filter(Boolean).length;
    const finished = trip.completed + paidCancelled + trip.no_show;
    const answered = responses.accepted + responses.declined;
    return {
      trend, trip, responses, driverStatus, guideStatus, permit, resortRequests, guideRequests, ratingCounts, averageRating,
      bookingCount: Math.min(bookings.length, LIMIT),
      completion: percent(trip.completed, finished),
      acceptance: percent(responses.accepted, answered),
      validGuides,
      safety: {
        open: Math.min(open!.length, LIMIT), resolved: Math.min(resolved!.length, LIMIT),
        urgentOpen: open!.slice(0, LIMIT).filter((report) => report.serious).length,
      },
      backlog: {
        open: Math.min(backlog.length, LIMIT),
        urgentOpen: Math.min(urgentBacklog.length, LIMIT),
      },
      limited: [bookings, offers, ...reports, ...drivers, ...guides, resorts, resortBookings, guideBookings, reviews, backlog, urgentBacklog].some((rows) => rows.length > LIMIT),
      limit: LIMIT,
    };
  },
});


/** Each kind of work is counted up to this many; the screen then says "99+". */
const WAITING_LIMIT = 100;

/**
 * Everything that waits for an admin, in one place (dashboard "Needs you now" and the side menu's numbers). Only
 * counts, no names. `onDate` = the town's date today (queries cannot read the clock).
 */
export const waiting = query({
  args: { onDate: v.string() },
  handler: async (ctx, { onDate }) => {
    const { tenantId } = await requirePermission(ctx, "verification:manage");
    await requirePermission(ctx, "dispute:resolve");
    const n = async (rows: Promise<unknown[]>) => Math.min((await rows).length, WAITING_LIMIT);
    const L = WAITING_LIMIT;
    const [
      sos, urgentReports, otherReports, qrPayments, refundsToSend, cashouts, stayRefunds, missedStays, missedTours, claims, chats,
      applications, drivers, guides, certificates, restaurants, stayPermits, restaurantPermits, trustedPapers, stayReviews, photos,
      accessRequests, inquiries, accountRequests, bugReports,
    ] = await Promise.all([
      n(ctx.db.query("sosEvents").withIndex("by_tenantId_and_acknowledgedAt", (q) => q.eq("tenantId", tenantId).eq("acknowledgedAt", undefined)).take(L)),
      n(ctx.db.query("reports").withIndex("by_tenantId_and_status_and_serious", (q) => q.eq("tenantId", tenantId).eq("status", "open").eq("serious", true)).take(L)),
      ctx.db.query("reports").withIndex("by_tenantId_and_status_and_serious", (q) => q.eq("tenantId", tenantId).eq("status", "open").eq("serious", false)).take(L),
      n(ctx.db.query("manualPayments").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "submitted")).take(L)),
      n(ctx.db.query("refundTransfers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "waiting")).take(L)),
      n(ctx.db.query("refundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "requested")).take(L)),
      n(ctx.db.query("stayRefundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "requested")).take(L)),
      n(unscannedStays(ctx, tenantId, onDate)),
      n(unscannedTours(ctx, tenantId, onDate)),
      n(ctx.db.query("restaurantClaims").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "escalated")).take(L)),
      n(ctx.db.query("chatReports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "open")).take(L)),
      n(ctx.db.query("partnerApplications").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "submitted")).take(L)),
      n(ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "pending")).take(L)),
      n(ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "pending")).take(L)),
      n(ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).filter((q) => q.eq(q.field("certificateUnchecked"), true)).take(L)),
      n(ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "pending")).take(L)),
      n(ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).filter((q) => q.eq(q.field("permitUpload.status"), "submitted")).take(L)),
      n(ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId)).filter((q) => q.eq(q.field("permitUpload.status"), "submitted")).take(L)),
      n(ctx.db.query("partnerPapers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "submitted")).take(L)),
      n(ctx.db.query("stayReviews").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "pending")).take(L)),
      n(ctx.db.query("spotPhotos").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "pending")).take(L)),
      n(ctx.db.query("partnerLeads").withIndex("by_tenantId_and_status_and_submittedAt", (q) => q.eq("tenantId", tenantId).eq("status", "new")).take(L)),
      n(ctx.db.query("listingInquiries").withIndex("by_tenantId_and_status_and_at", (q) => q.eq("tenantId", tenantId).eq("status", "new")).take(L)),
      n(ctx.db.query("accountRequests").withIndex("by_tenantId_and_status_and_submittedAt", (q) => q.eq("tenantId", tenantId).eq("status", "open")).take(L)),
      n(ctx.db.query("bugReports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "new")).take(L)),
    ]);
    const disputes = otherReports.filter((r) => DISPUTE_CATEGORIES.includes(r.category)).length;
    return {
      limit: WAITING_LIMIT,
      counts: {
        sos, urgentReports, reports: otherReports.length - disputes, disputes, qrPayments, refundsToSend, cashouts, stayRefunds,
        missedScans: Math.min(missedStays + missedTours, WAITING_LIMIT), claims, chats, applications, drivers, guides, certificates, restaurants,
        stayPermits, restaurantPermits, trustedPapers, stayReviews, photos, accessRequests, inquiries, accountRequests, bugReports,
      },
    };
  },
});

/** A bounded summary for the phone, without fetching the web analytics drill-downs. */
export const mobileOverview = query({
  args: { onDate: v.string() },
  handler: async (ctx, { onDate }) => {
    const { tenantId } = await requirePermission(ctx, "verification:manage");
    const today = Date.parse(`${onDate}T00:00:00+08:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate) || !Number.isFinite(today) || localDate(today) !== onDate) {
      throw new ConvexError({ code: "invalid_date" });
    }
    const start = today - 6 * DAY_MS;
    const end = today + DAY_MS;
    const queueLimit = 101;
    const bookingLimit = 500;
    const [bookings, drivers, reports, payments, requests, sos] = await Promise.all([
      ctx.db.query("bookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)
        .gte("_creationTime", start).lt("_creationTime", end)).order("desc").take(bookingLimit + 1),
      ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "pending")).take(queueLimit),
      ctx.db.query("reports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "open")).take(queueLimit),
      ctx.db.query("manualPayments").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "submitted")).take(queueLimit),
      ctx.db.query("accountRequests").withIndex("by_tenantId_and_status_and_submittedAt", (q) => q.eq("tenantId", tenantId).eq("status", "open")).take(queueLimit),
      ctx.db.query("sosEvents").withIndex("by_tenantId_and_acknowledgedAt", (q) => q.eq("tenantId", tenantId).eq("acknowledgedAt", undefined)).take(queueLimit),
    ]);
    const trend = Array.from({ length: 7 }, (_, index) => ({ date: localDate(start + index * DAY_MS), count: 0 }));
    const byDate = new Map(trend.map((day) => [day.date, day]));
    for (const booking of bookings.slice(0, bookingLimit)) {
      const day = byDate.get(localDate(booking._creationTime));
      if (day) day.count++;
    }
    return { trend, limited: bookings.length > bookingLimit, queue: {
      drivers: drivers.length, reports: reports.length, payments: payments.length, requests: requests.length, sos: sos.length,
    } };
  },
});
