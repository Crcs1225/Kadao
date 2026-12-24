import { datesEnding, earnedByDay, summarizeBusinessCharges, verificationTier } from "@kadao/core";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { DAY_MS, localDate } from "./lib/time";
import { restaurantServices } from "./restaurants";

/**
 * Overview pages of the restaurant and resort dashboards: what needs the owner now, today's numbers,
 * the business's share of online payments (never Kadao's fee) and what is left to set up.
 * The client passes `today` (tenant-local) so these queries never read the clock.
 */

const CHART_DAYS = 7;
/** Recent charges read for the takings (newest first). */
const MAX_CHARGES = 500;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KITCHEN = ["confirmed", "preparing", "cooking"] as const;
const ON_THE_WAY = ["ready", "out_for_delivery"] as const;
type OrderStatus = Doc<"restaurantOrders">["status"];

/** Held and released shares of recent charges, and what was earned on each of the last 7 days. */
async function takings(ctx: QueryCtx, businessId: Id<"restaurants"> | Id<"resorts">, today: string, earned: { date: string; amount: number }[]) {
  const charges = await ctx.db.query("gatewayCharges").withIndex("by_businessId", (q) => q.eq("business.id", businessId)).order("desc").take(MAX_CHARGES);
  return { ...summarizeBusinessCharges(charges), byDay: earnedByDay(earned, datesEnding(today, CHART_DAYS)) };
}

const firstName = (name: string | undefined) => name?.split(" ")[0] ?? "Guest";

export const restaurant = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    if (!DATE.test(today)) return null;
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return null;
    const byStatus = async (status: OrderStatus, n = 50) =>
      await ctx.db.query("restaurantOrders").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", status)).order("desc").take(n);

    const requested = await byStatus("requested");
    const kitchen = (await Promise.all(KITCHEN.map((s) => byStatus(s)))).flat();
    const onTheWay = (await Promise.all(ON_THE_WAY.map((s) => byStatus(s)))).flat();
    const served = await byStatus("served", 100);
    const servedToday = served.filter((o) => o.date === today).length;
    const events = await ctx.db.query("restaurantEvents").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", "requested")).take(50);
    const doneEvents = await ctx.db.query("restaurantEvents").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", "accepted")).order("desc").take(50);
    const menu = await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).take(200);
    const riders = await ctx.db.query("restaurantRiders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).take(30);
    const services = restaurantServices(r);

    const needsReply = [];
    for (const o of [...requested].sort((a, b) => (a.respondBy ?? 0) - (b.respondBy ?? 0)).slice(0, 5)) {
      const guest = await ctx.db.get("profiles", o.touristId);
      needsReply.push({ _id: o._id, code: o.code, guestFirstName: firstName(guest?.name), date: o.date, time: o.time, total: o.quote.total, fulfillment: o.fulfillment ?? "dine_in", respondBy: o.respondBy ?? null });
    }
    const upNext = [...kitchen, ...onTheWay].filter((o) => o.date === today).sort((a, b) => a.time.localeCompare(b.time)).slice(0, 6)
      .map((o) => ({ _id: o._id, code: o.code, time: o.time, status: o.status, fulfillment: o.fulfillment ?? "dine_in", items: o.items.reduce((n, i) => n + i.qty, 0) }));

    return {
      restaurant: { _id: r._id, name: r.name, status: r.status },
      counts: {
        needsReply: requested.length,
        inKitchen: kitchen.length,
        readyOrOut: onTheWay.length,
        servedToday,
        eventInquiries: events.length,
      },
      needsReply,
      upNext,
      takings: await takings(ctx, r._id, today, [
        ...served.filter((o) => o.chargeId && o.phaseAt?.served).map((o) => ({ date: localDate(o.phaseAt!.served!), amount: o.quote.itemsTotal + (o.quote.deliveryFee ?? 0) })),
        // Q24: paid event deposits count on the day the event was marked done.
        ...doneEvents.filter((e) => e.chargeId && e.completedAt !== undefined).map((e) => ({ date: localDate(e.completedAt!), amount: e.deposit ?? 0 })),
      ]),
      setup: [
        { key: "approved", label: "Listing approved by Kadao", done: r.status === "approved" },
        { key: "photo", label: "Restaurant photo", done: !!(r.photoId || r.demoPhoto) },
        { key: "menu", label: "At least 3 dishes available", done: menu.filter((i) => i.available).length >= 3 },
        { key: "services", label: "Pre-orders or events turned on", done: services.acceptsPreorders || services.acceptsEvents },
        ...(services.methods.includes("delivery") ? [{ key: "riders", label: "An active delivery rider", done: riders.some((x) => x.active) }] : []),
      ],
    };
  },
});

export const resort = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    if (!DATE.test(today)) return null;
    const me = await requirePermission(ctx, "resort:manage_listing");
    const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
    if (!resort) return null;
    const byStatus = async (status: "requested" | "inquiry" | "confirmed") =>
      await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", resort._id).eq("status", status)).order("desc").take(100);
    const requested = await byStatus("requested");
    const inquiries = (await byStatus("inquiry")).filter((b) => !b.reply);
    const allConfirmed = await byStatus("confirmed");
    const confirmed = allConfirmed.filter((b) => b.completedAt === undefined);
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const roomName = new Map(rooms.map((r) => [r._id, r.name]));

    const pickups = [];
    for (const b of confirmed) {
      const p = b.pickupBookingId ? await ctx.db.get("bookings", b.pickupBookingId) : null;
      if (p && (p.status === "offering" || p.status === "accepted" || p.status === "in_progress")) {
        pickups.push({ id: p._id, pickup: p.pickup, date: b.checkIn, status: p.status });
      }
    }
    const monthStart = Date.parse(`${today.slice(0, 7)}-01T00:00:00+08:00`);
    const monthEnd = Date.parse(`${today}T00:00:00+08:00`) + DAY_MS;
    const monthBookings = await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) =>
      q.eq("resortId", resort._id).eq("status", "confirmed").gte("_creationTime", monthStart).lt("_creationTime", monthEnd)).take(1001);
    const reviews = await ctx.db.query("stayReviews").withIndex("by_resortId_and_status", (q) =>
      q.eq("resortId", resort._id).eq("status", "approved")).order("desc").take(2);
    const stays = await Promise.all([...requested, ...allConfirmed].sort((a, b) => b._creationTime - a._creationTime).slice(0, 5).map(async (b) => ({
      id: b._id, guest: b.manualGuest?.name ?? firstName(b.touristId ? (await ctx.db.get("profiles", b.touristId))?.name : undefined),
      checkIn: b.checkIn, checkOut: b.checkOut, room: b.roomId ? roomName.get(b.roomId) ?? null : null,
      amount: b.stayQuote?.stayTotal ?? b.stayPrice?.total ?? null,
      status: b.completedAt !== undefined ? ("Completed" as const) : b.status === "confirmed" ? ("Confirmed" as const) : ("Requested" as const),
    })));
    const week = Array.from({ length: 7 }, (_, i) => localDate(Date.parse(`${today}T12:00:00+08:00`) + i * DAY_MS));
    const inventory = rooms.map((room) => ({
      id: room._id, name: room.name, units: room.units ?? 1, rate: room.nightlyRate,
      used: confirmed.filter((b) => b.roomId === room._id && b.checkIn <= today && b.checkOut > today).length,
    }));
    const needsReply = [];
    for (const b of [...requested, ...inquiries].sort((a, b) => a._creationTime - b._creationTime).slice(0, 5)) {
      const guest = b.touristId ? await ctx.db.get("profiles", b.touristId) : null;
      needsReply.push({
        _id: b._id, kind: b.status === "inquiry" ? ("inquiry" as const) : ("request" as const), guestFirstName: b.manualGuest?.name ?? firstName(guest?.name),
        roomName: b.roomId ? roomName.get(b.roomId) ?? null : null, checkIn: b.checkIn, checkOut: b.checkOut, guests: b.guests ?? null,
      });
    }
    const arrivals = [];
    for (const b of confirmed.filter((b) => b.checkIn >= today).sort((a, b) => a.checkIn.localeCompare(b.checkIn)).slice(0, 6)) {
      const guest = b.touristId ? await ctx.db.get("profiles", b.touristId) : null;
      arrivals.push({ _id: b._id, guestFirstName: b.manualGuest?.name ?? firstName(guest?.name), roomName: b.roomId ? roomName.get(b.roomId) ?? null : null, checkIn: b.checkIn, checkOut: b.checkOut, depositPaid: b.chargeId !== undefined });
    }

    return {
      resort: { _id: resort._id, name: resort.name, tier: verificationTier(resort.permit, today),
        permitExpires: resort.permit?.expiresOn ?? null, rating: resort.rating, ratingCount: resort.ratingCount },
      monthBookings: monthBookings.length,
      week: week.map((date) => ({ date,
        booked: confirmed.filter((b) => b.checkIn <= date && b.checkOut > date).length,
        pending: requested.filter((b) => b.checkIn <= date && b.checkOut > date).length,
      })),
      inventory,
      stays,
      pickups: pickups.slice(0, 4),
      reviews: reviews.map((review) => ({ id: review._id, rating: review.rating, comment: review.comment, replied: !!review.reply })),
      counts: {
        needsReply: requested.length + inquiries.length,
        arrivalsToday: confirmed.filter((b) => b.checkIn === today).length,
        departuresToday: confirmed.filter((b) => b.checkOut === today).length,
        staysTonight: confirmed.filter((b) => b.checkIn <= today && b.checkOut > today).length,
        units: rooms.reduce((n, r) => n + (r.units ?? 1), 0),
        activePickups: pickups.length,
      },
      needsReply,
      arrivals,
      takings: await takings(ctx, resort._id, today, allConfirmed.filter((b) => b.completedAt !== undefined && b.chargeId && b.stayQuote).map((b) => ({
        date: localDate(b.completedAt!), amount: b.stayQuote!.deposit,
      }))),
      setup: [
        { key: "permit", label: "Business permit on file", done: resort.permit?.status === "on_file" },
        { key: "photos", label: "At least 3 photos", done: (resort.gallery?.length ?? 0) >= 3 || !!resort.demoMedia },
        { key: "rooms", label: "Rooms with rates", done: rooms.length > 0 },
        { key: "location", label: "Map pin for pick-ups", done: !!resort.location },
        { key: "deposit", label: "Online booking deposit", done: resort.depositPercent !== undefined },
      ],
    };
  },
});


/** Owner-only analytics for the last twelve months of stay check-ins. */
export const resortReports = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    if (!DATE.test(today) || !Number.isFinite(Date.parse(`${today}T00:00:00Z`))) return null;
    const me = await requirePermission(ctx, "resort:manage_listing");
    const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
    if (!resort) return null;
    const base = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    const months = Array.from({ length: 12 }, (_, index) => {
      const date = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - 11 + index, 1));
      return { month: date.toISOString().slice(0, 7), bookings: 0, guests: 0, completedValue: 0, releasedDeposits: 0 };
    });
    const first = `${months[0]!.month}-01`;
    const next = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
    const found = await ctx.db.query("resortBookings").withIndex("by_resortId_and_checkIn", (q) => q.eq("resortId", resort._id).gte("checkIn", first).lt("checkIn", next)).order("desc").take(2001);
    const stays = found.slice(0, 2000);
    const buckets = new Map(months.map((month) => [month.month, month]));
    const days = datesEnding(today, 31).map((date) => ({ date, bookings: 0, guests: 0, completedValue: 0 }));
    const dailyBuckets = new Map(days.map((day) => [day.date, day]));
    const todayEnd = Date.parse(`${today}T00:00:00+08:00`) + DAY_MS;
    const weekStart = todayEnd - 7 * DAY_MS;
    const monthStart = Date.parse(`${today.slice(0, 7)}-01T00:00:00+08:00`);
    const yearStart = Date.parse(`${today.slice(0, 4)}-01-01T00:00:00+08:00`);
    const totals = { weekValue: 0, monthValue: 0, yearValue: 0, weekGuests: 0, monthGuests: 0, yearGuests: 0, releasedDeposits: 0 };
    for (const stay of stays) {
      if (stay.status !== "confirmed") continue;
      const bucket = buckets.get(stay.checkIn.slice(0, 7));
      if (!bucket) continue;
      if (stay.checkIn <= today) {
        bucket.bookings++;
        bucket.guests += stay.guests ?? 1;
      }
      const arrivalDay = dailyBuckets.get(stay.checkIn);
      if (arrivalDay) { arrivalDay.bookings++; arrivalDay.guests += stay.guests ?? 1; }
      const checkIn = Date.parse(`${stay.checkIn}T00:00:00+08:00`);
      if (checkIn >= yearStart && checkIn < todayEnd) totals.yearGuests += stay.guests ?? 1;
      if (checkIn >= monthStart && checkIn < todayEnd) totals.monthGuests += stay.guests ?? 1;
      if (checkIn >= weekStart && checkIn < todayEnd) totals.weekGuests += stay.guests ?? 1;
      if (stay.completedAt === undefined || stay.completedAt >= todayEnd) continue;
      const amount = stay.stayQuote?.stayTotal ?? stay.stayPrice?.total ?? 0;
      const completedDate = localDate(stay.completedAt);
      const completedMonth = buckets.get(completedDate.slice(0, 7));
      if (completedMonth) completedMonth.completedValue += amount;
      const completedDay = dailyBuckets.get(completedDate);
      if (completedDay) completedDay.completedValue += amount;
      if (stay.completedAt >= yearStart) totals.yearValue += amount;
      if (stay.completedAt >= monthStart) totals.monthValue += amount;
      if (stay.completedAt >= weekStart) totals.weekValue += amount;
      if (stay.chargeId) {
        const charge = await ctx.db.get("gatewayCharges", stay.chargeId);
        if (charge?.status === "released") {
          const deposit = Math.max(0, charge.businessShare - charge.refunded);
          bucket.releasedDeposits += deposit;
          totals.releasedDeposits += deposit;
        }
      }
    }
    return { months, days, totals, truncated: found.length > 2000, from: first, through: today };
  },
});
