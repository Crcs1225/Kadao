import { datesEnding, earnedByDay, summarizeBusinessCharges, verificationTier } from "@kadao/core";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { localDate } from "./lib/time";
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

    let activePickups = 0;
    for (const b of confirmed) {
      const p = b.pickupBookingId ? await ctx.db.get("bookings", b.pickupBookingId) : null;
      if (p && (p.status === "offering" || p.status === "accepted" || p.status === "in_progress")) activePickups++;
    }
    const needsReply = [];
    for (const b of [...requested, ...inquiries].sort((a, b) => a._creationTime - b._creationTime).slice(0, 5)) {
      const guest = await ctx.db.get("profiles", b.touristId);
      needsReply.push({
        _id: b._id, kind: b.status === "inquiry" ? ("inquiry" as const) : ("request" as const), guestFirstName: firstName(guest?.name),
        roomName: b.roomId ? roomName.get(b.roomId) ?? null : null, checkIn: b.checkIn, checkOut: b.checkOut, guests: b.guests ?? null,
      });
    }
    const arrivals = [];
    for (const b of confirmed.filter((b) => b.checkIn >= today).sort((a, b) => a.checkIn.localeCompare(b.checkIn)).slice(0, 6)) {
      const guest = await ctx.db.get("profiles", b.touristId);
      arrivals.push({ _id: b._id, guestFirstName: firstName(guest?.name), roomName: b.roomId ? roomName.get(b.roomId) ?? null : null, checkIn: b.checkIn, checkOut: b.checkOut, depositPaid: b.chargeId !== undefined });
    }

    return {
      resort: { _id: resort._id, name: resort.name, tier: verificationTier(resort.permit, today) },
      counts: {
        needsReply: requested.length + inquiries.length,
        arrivalsToday: confirmed.filter((b) => b.checkIn === today).length,
        departuresToday: confirmed.filter((b) => b.checkOut === today).length,
        staysTonight: confirmed.filter((b) => b.checkIn <= today && b.checkOut > today).length,
        units: rooms.reduce((n, r) => n + (r.units ?? 1), 0),
        activePickups,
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
        { key: "location", label: "Map location for TODA pick-ups", done: !!resort.location },
        { key: "deposit", label: "Deposit for online bookings set", done: resort.depositPercent !== undefined },
      ],
    };
  },
});
