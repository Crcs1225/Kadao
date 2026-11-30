import { ConvexError, v } from "convex/values";

import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { unansweredAfter } from "@kadao/core";
import { requirePermission } from "./lib/auth";
import { localDate } from "./lib/time";
import { idempotentMutation } from "./lib/idempotency";

/**
 * P2-16: event-space inquiries (birthdays, reunions, team dinners). No money moves here: the
 * customer sends the date, time, group size and occasion; the restaurant accepts with its terms
 * or declines with a reason. A deposit for events would go through the gateway like pre-orders.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS_AHEAD = 180;
const MAX_OPEN_PER_RESTAURANT = 2;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function eventAt(date: string, time: string) {
  const at = Date.parse(`${date}T${time}:00+08:00`);
  if (!DATE.test(date) || !TIME.test(time) || !Number.isFinite(at) || localDate(at) !== date) throw new ConvexError({ code: "invalid_event_time" });
  return at;
}

async function notify(ctx: MutationCtx, e: Doc<"restaurantEvents">, profileId: Id<"profiles"> | null, title: string, body: string) {
  if (profileId) await ctx.db.insert("notifications", { tenantId: e.tenantId, profileId, type: "booking", title, body, bookingId: null, read: false });
}

async function present(ctx: QueryCtx, e: Doc<"restaurantEvents">, today: string) {
  const r = await ctx.db.get("restaurants", e.restaurantId);
  return {
    _id: e._id, _creationTime: e._creationTime, date: e.date, time: e.time, guests: e.guests, occasion: e.occasion, message: e.message,
    // A request nobody answered before the date is shown as expired (nothing to do anymore).
    status: e.status === "requested" && unansweredAfter(e.date, today) ? ("expired" as const) : e.status, reply: e.reply ?? null,
    restaurant: { _id: e.restaurantId, name: r?.name ?? "Restaurant", address: r?.address ?? "", phone: r?.phone ?? null },
  };
}

/** Ask a restaurant to host an event in its space. */
export const request = idempotentMutation("restaurantEvents.request", {
  args: { restaurantId: v.id("restaurants"), date: v.string(), time: v.string(), guests: v.number(), occasion: v.string(), message: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const r = await ctx.db.get("restaurants", args.restaurantId);
    if (!r || r.tenantId !== me.tenantId || r.status !== "approved" || !r.ownerId) throw new ConvexError({ code: "restaurant_not_found" });
    const owner = await ctx.db.get("profiles", r.ownerId);
    if (!r.acceptsEvents || !owner || owner.suspended) throw new ConvexError({ code: "events_unavailable" });
    const at = eventAt(args.date, args.time);
    const now = Date.now();
    if (at < now + DAY_MS || at > now + MAX_DAYS_AHEAD * DAY_MS) throw new ConvexError({ code: "invalid_event_time" });
    const capacity = r.eventCapacity ?? 0;
    if (!Number.isInteger(args.guests) || args.guests < 2 || args.guests > capacity) throw new ConvexError({ code: "invalid_event_guests", max: capacity });
    const occasion = args.occasion.trim();
    const message = args.message.trim();
    if (occasion.length < 3 || occasion.length > 80) throw new ConvexError({ code: "invalid_occasion" });
    if (message.length > 1000) throw new ConvexError({ code: "invalid_message" });
    const open = await ctx.db.query("restaurantEvents").withIndex("by_touristId_and_restaurantId_and_status", (q) =>
      q.eq("touristId", me._id).eq("restaurantId", r._id).eq("status", "requested")).take(MAX_OPEN_PER_RESTAURANT);
    if (open.length >= MAX_OPEN_PER_RESTAURANT) throw new ConvexError({ code: "too_many_open_requests" });
    const id = await ctx.db.insert("restaurantEvents", {
      tenantId: r.tenantId, restaurantId: r._id, touristId: me._id, date: args.date, time: args.time, guests: args.guests, occasion, message, status: "requested",
    });
    const e = (await ctx.db.get("restaurantEvents", id))!;
    await notify(ctx, e, r.ownerId, "New event inquiry", `${occasion}: ${args.guests} guests on ${args.date} at ${args.time}. Answer in your restaurant dashboard.`);
    return id;
  },
});

export const mine = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("restaurantEvents").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(50);
    return await Promise.all(rows.map((e) => present(ctx, e, today)));
  },
});

/** The customer withdraws an inquiry, or cancels an accepted event (the restaurant is told). */
export const cancel = mutation({
  args: { eventId: v.id("restaurantEvents") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const e = await ctx.db.get("restaurantEvents", args.eventId);
    if (!e || e.touristId !== me._id) throw new ConvexError({ code: "request_not_found" });
    if (e.status === "cancelled") return null;
    if (e.status !== "requested" && e.status !== "accepted") throw new ConvexError({ code: "cannot_cancel" });
    await ctx.db.patch("restaurantEvents", e._id, { status: "cancelled" });
    const r = await ctx.db.get("restaurants", e.restaurantId);
    await notify(ctx, e, r?.ownerId ?? null, "Event cancelled", `${e.occasion} on ${e.date} at ${e.time} was cancelled by the customer.`);
    return null;
  },
});

// ───────────────────────── restaurant ─────────────────────────

/** The restaurant's event inquiries by status. Customers appear by first name only. */
export const inbox = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return [];
    const rows = [];
    for (const status of ["requested", "accepted", "declined", "cancelled"] as const) {
      const docs = await ctx.db.query("restaurantEvents").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", status)).order("desc").take(50);
      for (const e of docs) {
        const guest = await ctx.db.get("profiles", e.touristId);
        rows.push({ ...(await present(ctx, e, today)), guestFirstName: guest?.name.split(" ")[0] ?? "Guest" });
      }
    }
    return rows;
  },
});

/** Accept with the terms (set menu, deposit, how to pay) or decline with a reason. */
export const answer = mutation({
  args: { eventId: v.id("restaurantEvents"), accept: v.boolean(), reply: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    const e = await ctx.db.get("restaurantEvents", args.eventId);
    if (!r || !e || e.restaurantId !== r._id) throw new ConvexError({ code: "request_not_found" });
    if (e.status !== "requested") throw new ConvexError({ code: "already_answered" });
    if (e.date < localDate(Date.now())) throw new ConvexError({ code: "request_expired" });
    const reply = args.reply.trim();
    if (reply.length < 3 || reply.length > 1000) throw new ConvexError({ code: "invalid_reason" });
    await ctx.db.patch("restaurantEvents", e._id, { status: args.accept ? "accepted" : "declined", reply });
    await notify(ctx, e, e.touristId, args.accept ? "Event accepted" : "Event declined", `${r.name}: ${reply}`);
    return null;
  },
});
