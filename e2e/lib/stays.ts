import type { Id } from "@kadao/backend/dataModel";

import { api, type Client } from "./convex";
import { manilaDate } from "./env";

/** A room of the resort with a unit free for the night `days` from today. */
export async function freeRoom<R extends { _id: Id<"rooms"> }>(tourist: Client, resortId: Id<"resorts">, rooms: R[], days: number) {
  for (const room of rooms) {
    const [night] = await tourist.query(api.resorts.availability, { resortId, roomId: room._id, checkIn: manilaDate(days), checkOut: manilaDate(days + 1) });
    if (night && night.available > 0) return room;
  }
  return undefined;
}
