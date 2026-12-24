import { v } from "convex/values";

import { query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { feeUnpaid } from "./guideFees";
import { requirePermission } from "./lib/auth";
import { stayHasEnded } from "./lib/stays";
import { localDate } from "./lib/time";
import { eventStatus } from "./restaurantEvents";
import { type BookingPhase, countOf, dayRange, eventWords, guideWords, orderWords, rideWords, type StatusTone, stayWords } from "@kadao/core";

/**
 * One list of everything a tourist booked or ordered: rides, tours, stays, restaurant pre-orders,
 * event inquiries and guide tours. Each row says what it is, when, its status in plain words (core statusWords.ts),
 * what (if anything) the tourist should do next, and where to open it.
 */

const PER_TYPE = 50;

export type BookingType = "ride" | "tour" | "stay" | "restaurant" | "event" | "guide";

type Row = {
  key: string;
  type: BookingType;
  title: string;
  detail: string;
  /** When it happens (ms); used to sort upcoming first, then most recent. */
  at: number;
  phase: BookingPhase;
  status: string;
  tone: StatusTone;
  /** Total the tourist pays or paid (centavos), if known. */
  amount: number | null;
  /** The next step for the tourist, if any (pay, pay the deposit…). */
  action: string | null;
  href: string;
  /** Finished and not rated yet: the rating form is on `href`. */
  canRate: boolean;
  /** Finished: where to book the same thing again (a web path, like `href`). */
  again: string | null;
};

const manilaAt = (date: string, time = "12:00") => Date.parse(`${date}T${time}:00+08:00`);

async function rides(ctx: QueryCtx, touristId: Id<"profiles">, today: string): Promise<Row[]> {
  const rows = await ctx.db.query("bookings").withIndex("by_touristId", (q) => q.eq("touristId", touristId)).order("desc").take(PER_TYPE);
  const places = new Map<string, string>();
  const tours = new Map<string, string>();
  const out: Row[] = [];
  for (const b of rows) {
    let title = b.dropoffName ?? "Ride";
    if (b.tourId) {
      if (!tours.has(b.tourId)) tours.set(b.tourId, (await ctx.db.get("tours", b.tourId))?.name ?? "Tour");
      title = tours.get(b.tourId)!;
    } else if (!b.dropoffName && b.destinationSlug) {
      if (!places.has(b.destinationSlug)) {
        const d = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", b.tenantId).eq("slug", b.destinationSlug!)).unique();
        places.set(b.destinationSlug, d?.name ?? b.destinationSlug);
      }
      title = places.get(b.destinationSlug)!;
    }
    // A ride booked for another day has its driver, but nobody is on the way yet.
    const later = b.status === "accepted" && b.pickupAt !== undefined && localDate(b.pickupAt) > today;
    const s = rideWords({ status: b.status, scheduled: b.dispatchScheduled, later });
    const done = b.status === "completed";
    const boat = b.pickupPlace?.startsWith("boat:") ?? false;
    out.push({
      key: `b:${b._id}`, type: b.kind === "tour" ? "tour" : "ride", title,
      detail: `${b.returnOf ? "Way back · " : ""}From ${b.pickup}`,
      at: b.pickupAt ?? b._creationTime, phase: s.phase, status: s.label, tone: s.tone,
      amount: b.quote.total, action: b.status === "pending_payment" ? b.quote.prepaid ? "Pay for the ride" : "Pay the booking fee" : null,
      href: b.status === "pending_payment" ? `/dashboard/checkout/${b._id}` : `/dashboard/bookings/${b._id}`,
      canRate: done && b.driverId !== null && (await ctx.db.query("reviews").withIndex("by_bookingId", (q) => q.eq("bookingId", b._id)).first()) === null,
      again: !done ? null : b.tourId ? `/dashboard/tours/${b.tourId}`
        : b.destinationSlug ? `/dashboard/book?${new URLSearchParams({ ...(boat ? { vehicle: "boat" } : {}), to: b.destinationSlug })}` : "/dashboard/book",
    });
  }
  return out;
}

async function stays(ctx: QueryCtx, touristId: Id<"profiles">, today: string): Promise<Row[]> {
  const rows = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", touristId)).order("desc").take(PER_TYPE);
  const resorts = new Map<string, Doc<"resorts"> | null>();
  const out: Row[] = [];
  for (const b of rows) {
    if (!resorts.has(b.resortId)) resorts.set(b.resortId, await ctx.db.get("resorts", b.resortId));
    const resort = resorts.get(b.resortId);
    const room = b.roomId ? await ctx.db.get("rooms", b.roomId) : null;
    const ended = b.completedAt !== undefined || b.checkOut < today;
    const depositDue = b.status === "confirmed" && b.stayQuote !== undefined && b.chargeId === undefined && b.completedAt === undefined && b.checkIn >= today;
    const s = stayWords({ status: b.status, checkIn: b.checkIn, checkOut: b.checkOut, done: b.completedAt !== undefined, answered: Boolean(b.reply), depositDue, closedBy: b.closed?.by }, today);
    out.push({
      key: `s:${b._id}`, type: "stay", title: resort?.name ?? "Stay",
      detail: b.roomId ? `${room?.name ?? "Room"} · ${dayRange(b.checkIn, b.checkOut)}` : "General inquiry",
      at: manilaAt(b.checkIn, "14:00"), phase: s.phase, status: s.label, tone: s.tone,
      amount: b.stayPrice?.total ?? b.stayQuote?.stayTotal ?? null, action: depositDue ? "Pay the deposit" : null,
      href: depositDue ? `/dashboard/checkout/stay/${b._id}` : "/dashboard/stays/requests",
      canRate: stayHasEnded(b, today) && (await ctx.db.query("stayReviews").withIndex("by_stayId", (q) => q.eq("stayId", b._id)).first()) === null,
      again: b.status === "confirmed" && ended ? `/dashboard/stays/${b.resortId}` : null,
    });
  }
  return out;
}

const HOW = { dine_in: "Dine-in", pickup: "Pickup", delivery: "Delivery" } as const;

async function orders(ctx: QueryCtx, touristId: Id<"profiles">): Promise<Row[]> {
  const rows = await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", touristId)).order("desc").take(PER_TYPE);
  const names = new Map<string, string>();
  const out: Row[] = [];
  for (const o of rows) {
    // An unpaid order that was dropped never existed for the customer.
    if (o.status === "cancelled" && !o.chargeId) continue;
    if (!names.has(o.restaurantId)) names.set(o.restaurantId, (await ctx.db.get("restaurants", o.restaurantId))?.name ?? "Restaurant");
    const s = orderWords({ status: o.status, fulfillment: o.fulfillment ?? "dine_in", cancelledBy: o.cancelledBy });
    const dishes = o.items.reduce((n, i) => n + i.qty, 0);
    out.push({
      key: `o:${o._id}`, type: "restaurant", title: names.get(o.restaurantId)!,
      detail: `${HOW[o.fulfillment ?? "dine_in"]} · ${dishes} ${dishes === 1 ? "dish" : "dishes"} · order ${o.code}`,
      at: manilaAt(o.date, o.time), phase: s.phase, status: s.label, tone: s.tone,
      amount: o.quote.total, action: o.status === "pending_payment" ? "Pay the order" : null,
      href: o.status === "pending_payment" ? `/dashboard/checkout/restaurant/${o._id}` : `/dashboard/restaurants/orders/${o._id}`,
      canRate: false, again: o.status === "served" ? `/dashboard/restaurants/${o.restaurantId}` : null,
    });
  }
  return out;
}

async function events(ctx: QueryCtx, touristId: Id<"profiles">, today: string): Promise<Row[]> {
  const rows = await ctx.db.query("restaurantEvents").withIndex("by_touristId", (q) => q.eq("touristId", touristId)).order("desc").take(PER_TYPE);
  const out: Row[] = [];
  for (const e of rows) {
    const r = await ctx.db.get("restaurants", e.restaurantId);
    const s = eventWords({ status: eventStatus(e, today), date: e.date, completed: e.completedAt !== undefined }, today);
    const deposit = e.deposit ?? 0;
    const depositDue = e.status === "accepted" && deposit > 0 && !e.chargeId && e.date > today;
    out.push({
      key: `e:${e._id}`, type: "event", title: `${e.occasion} · ${r?.name ?? "Restaurant"}`, detail: countOf(e.guests, "guest"),
      at: manilaAt(e.date, e.time), phase: s.phase, status: s.label, tone: s.tone,
      amount: deposit > 0 ? deposit + (e.bookingFee ?? 0) : null, action: depositDue ? "Pay the deposit" : null, href: `/dashboard/restaurants/events/${e._id}`,
      canRate: false, again: s.phase === "past" ? `/dashboard/restaurants/${e.restaurantId}` : null,
    });
  }
  return out;
}

async function guideTours(ctx: QueryCtx, touristId: Id<"profiles">, today: string): Promise<Row[]> {
  const rows = await ctx.db.query("guideBookings").withIndex("by_touristId", (q) => q.eq("touristId", touristId)).order("desc").take(PER_TYPE);
  const out: Row[] = [];
  for (const g of rows) {
    const guide = await ctx.db.get("guides", g.guideId);
    const profile = guide ? await ctx.db.get("profiles", guide.profileId) : null;
    const s = guideWords({ status: g.status, date: g.date, feeUnpaid: feeUnpaid(g), closedBy: g.closed?.by }, today);
    out.push({
      key: `g:${g._id}`, type: "guide", title: `Guide: ${profile?.name ?? "Local guide"}`,
      detail: `${g.groupSize} ${g.groupSize === 1 ? "person" : "people"} · ${g.request.kind === "fullDay" ? "Full day" : `${g.request.hours} h`} · cash to the guide`,
      at: manilaAt(g.date, g.startTime), phase: s.phase, status: s.label, tone: s.tone, amount: g.quote.total, action: null, href: "/dashboard/guides",
      canRate: g.status === "completed" && (await ctx.db.query("guideReviews").withIndex("by_guideBookingId", (q) => q.eq("guideBookingId", g._id)).first()) === null,
      again: s.phase === "past" ? `/guides/${g.guideId}` : null,
    });
  }
  return out;
}

const PHASE_ORDER: Record<BookingPhase, number> = { active: 0, upcoming: 1, past: 2, closed: 3 };

/** Everything the tourist booked or ordered, most relevant first: happening now, then upcoming (soonest first), then past. */
export const list = query({
  args: {
    type: v.union(v.literal("all"), v.literal("ride"), v.literal("tour"), v.literal("stay"), v.literal("restaurant"), v.literal("event"), v.literal("guide")),
    /** The app's Manila date: queries never read the clock. */
    today: v.string(),
  },
  handler: async (ctx, { type, today }) => {
    const me = await requirePermission(ctx, "booking:create");
    const want = (t: BookingType | "rides") => type === "all" || type === t || (t === "rides" && (type === "ride" || type === "tour"));
    const groups = await Promise.all([
      want("rides") ? rides(ctx, me._id, today) : [],
      want("stay") ? stays(ctx, me._id, today) : [],
      want("restaurant") ? orders(ctx, me._id) : [],
      want("event") ? events(ctx, me._id, today) : [],
      want("guide") ? guideTours(ctx, me._id, today) : [],
    ]);
    const rows = groups.flat().filter((r) => type === "all" || r.type === type);
    rows.sort((a, b) => PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] || (a.phase === "upcoming" || a.phase === "active" ? a.at - b.at : b.at - a.at));
    return {
      rows,
      counts: {
        active: rows.filter((r) => r.phase === "active").length,
        upcoming: rows.filter((r) => r.phase === "upcoming").length,
        needsAction: rows.filter((r) => r.action).length,
      },
    };
  },
});
