import { ConvexError } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { DAY_MS, localDate } from "./time";

export function isStayDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}

export const MAX_STAY_NIGHTS = 30;
export const MAX_ROOM_UNITS = 50;

function addStayDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export const nextStayDate = (date: string) => addStayDays(date, 1);

export async function stayAvailability(ctx: QueryCtx, room: Doc<"rooms">, from: string, until: string) {
  // A stay overlapping the final requested night can end at most 29 days later.
  const lastCheckout = addStayDays(until, MAX_STAY_NIGHTS - 1);
  const maxRows = ((Date.parse(lastCheckout) - Date.parse(from)) / DAY_MS) * MAX_ROOM_UNITS;
  const bookings = await ctx.db.query("resortBookings")
    .withIndex("by_roomId_and_status_and_checkOut", (q) => q.eq("roomId", room._id).eq("status", "confirmed").gt("checkOut", from).lte("checkOut", lastCheckout))
    .take(maxRows + 1);
  if (bookings.length > maxRows) throw new ConvexError({ code: "stay_inventory_unavailable" });
  const overlaps = bookings.filter((booking) => booking.checkIn < until);
  const days = [];
  for (let date = from; date < until; date = nextStayDate(date)) {
    const occupied = overlaps.filter((stay) => stay.checkIn <= date && date < stay.checkOut).length;
    days.push({ date, available: Math.max(0, (room.units ?? 1) - occupied) });
  }
  return days;
}

export async function assertRoomCommitments(
  ctx: QueryCtx, room: Doc<"rooms">, units: number, capacity: number, today: string,
) {
  const fewerUnits = units < (room.units ?? 1);
  const smallerCapacity = capacity < room.capacity;
  if (!fewerUnits && !smallerCapacity) return;

  const bookings = await ctx.db.query("resortBookings")
    .withIndex("by_roomId_and_status_and_checkOut", (q) => q.eq("roomId", room._id).eq("status", "confirmed").gt("checkOut", today))
    .take(4_551);
  if (bookings.length > 4_550) throw new ConvexError({ code: "stay_room_inventory_check_limit" });
  if (smallerCapacity && bookings.some((stay) => (stay.guests ?? 1) > capacity)) {
    throw new ConvexError({ code: "stay_room_has_larger_groups" });
  }
  if (!fewerUnits) return;

  const changes = new Map<string, number>();
  for (const stay of bookings) {
    const start = stay.checkIn < today ? today : stay.checkIn;
    changes.set(start, (changes.get(start) ?? 0) + 1);
    changes.set(stay.checkOut, (changes.get(stay.checkOut) ?? 0) - 1);
  }
  let occupied = 0;
  for (const date of [...changes.keys()].sort()) {
    occupied += changes.get(date)!;
    if (occupied > units) throw new ConvexError({ code: "stay_room_units_reserved" });
  }
}

export function stayQuote(resort: Doc<"resorts">, room: Doc<"rooms">, from: string, until: string) {
  const subtotal = room.nightlyRate * Math.round((Date.parse(until) - Date.parse(from)) / DAY_MS);
  const promo = (resort.promos ?? []).filter((rule) => rule.from <= from && rule.through >= from && nextStayDate(rule.through) >= until)
    .sort((a, b) => b.percent - a.percent || a.id.localeCompare(b.id))[0];
  const discount = promo ? Math.round(subtotal * promo.percent / 100) : 0;
  return { nightlyRate: room.nightlyRate, discount, total: subtotal - discount, promoName: promo?.name ?? null };
}

export const stayToday = () => localDate(Date.now());
