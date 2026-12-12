import { canCloseUnits } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { isStayDate, MAX_CLOSE_NIGHTS, nextStayDate, roomClosuresBetween, stayAvailability } from "./lib/stayInventory";
import { DAY_MS, localDate } from "./lib/time";
import { ownResort } from "./lib/stays";

/**
 * The resort owner's availability calendar: for each room and night, the units booked (confirmed
 * stays), closed by the owner and still free, plus the requests waiting for an answer. Closing
 * nights takes units off sale (maintenance, private use); booked units can never be closed.
 */

const MAX_CALENDAR_DAYS = 42;

async function ownRoom(ctx: QueryCtx, roomId: Id<"rooms">) {
  const { me, resort } = await ownResort(ctx);
  const room = await ctx.db.get("rooms", roomId);
  if (!room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_room" });
  return { me, resort, room };
}

const span = (from: string, until: string) => Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** Nights `from` (inclusive) to `until` (exclusive) for every room of the owner's place. */
export const month = query({
  args: { from: v.string(), until: v.string() },
  handler: async (ctx, { from, until }) => {
    const me = await requirePermission(ctx, "resort:manage_listing");
    // No place linked yet: an empty calendar (the screens say so), not an error page.
    const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
    if (!resort) return [];
    if (!isStayDate(from) || !isStayDate(until) || span(from, until) < 1 || span(from, until) > MAX_CALENDAR_DAYS) throw new ConvexError({ code: "invalid_dates" });
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const requested = await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", resort._id).eq("status", "requested")).take(200);
    return await Promise.all(rooms.map(async (room) => {
      const days = await stayAvailability(ctx, room, from, until);
      const waiting = requested.filter((b) => b.roomId === room._id && b.checkIn < until && b.checkOut > from);
      const closures = await roomClosuresBetween(ctx, room, from, until);
      return {
        _id: room._id, name: room.name, units: room.units ?? 1,
        days: days.map((d) => ({ ...d, requested: waiting.filter((b) => b.checkIn <= d.date && d.date < b.checkOut).length })),
        closures: closures.map((c) => ({ _id: c._id, from: c.from, until: c.until, units: c.units, note: c.note })),
      };
    }));
  },
});

/** Close `units` of a room for nights `from` to `until` (exclusive). Only units not already booked. */
export const close = mutation({
  args: { roomId: v.id("rooms"), from: v.string(), until: v.string(), units: v.number(), note: v.string() },
  returns: v.id("roomClosures"),
  handler: async (ctx, args) => {
    const { me, resort, room } = await ownRoom(ctx, args.roomId);
    const today = localDate(Date.now());
    if (!isStayDate(args.from) || !isStayDate(args.until) || args.from < today || span(args.from, args.until) < 1 || span(args.from, args.until) > MAX_CLOSE_NIGHTS) {
      throw new ConvexError({ code: "invalid_dates" });
    }
    const note = args.note.trim();
    if (note.length > 120) throw new ConvexError({ code: "invalid_note" });
    // Check night by night in chunks the inventory helper accepts.
    const nights: { units: number; booked: number; closed: number }[] = [];
    for (let start = args.from; start < args.until;) {
      let end = start;
      for (let i = 0; i < 30 && end < args.until; i++) end = nextStayDate(end);
      for (const d of await stayAvailability(ctx, room, start, end)) nights.push({ units: room.units ?? 1, booked: d.booked, closed: d.closed });
      start = end;
    }
    if (!canCloseUnits(nights, args.units)) throw new ConvexError({ code: "units_booked" });
    const id = await ctx.db.insert("roomClosures", { tenantId: resort.tenantId, resortId: resort._id, roomId: room._id, from: args.from, until: args.until, units: args.units, note });
    await audit(ctx, { tenantId: resort.tenantId, actorId: me._id, action: "room.closed", entity: "roomClosures", entityId: id, detail: `${room.name}: ${args.units} from ${args.from} to ${args.until}` });
    return id;
  },
});

/** Open the nights again. */
export const reopen = mutation({
  args: { closureId: v.id("roomClosures") },
  returns: v.null(),
  handler: async (ctx, { closureId }) => {
    const { me, resort } = await ownResort(ctx);
    const c = await ctx.db.get("roomClosures", closureId);
    if (!c || c.resortId !== resort._id) throw new ConvexError({ code: "unknown_room" });
    await ctx.db.delete("roomClosures", c._id);
    await audit(ctx, { tenantId: resort.tenantId, actorId: me._id, action: "room.reopened", entity: "roomClosures", entityId: c._id, detail: `${c.from} to ${c.until}` });
    return null;
  },
});
