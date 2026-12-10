import type { Centavos } from "./money";
import { straightKm, type TripType } from "./charter";

/**
 * Booked charters (decided 2026-12-08): a paid charter is matched to a driver at once, even days
 * ahead, so the driver can plan their day. Pure rules; the backend applies them in lib/dispatch.ts.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;

/** From this long before pickup the booked ride is "due": the driver leaves the line and gets ready. */
export const CHARTER_DUE_MS = HOUR;
/** Average speed used to estimate how long a ride keeps the driver busy (rough, town roads). */
const KM_PER_HOUR = 20;
/** Time between two trips of the same driver (travel to the next pickup, a short rest). */
export const CHARTER_GAP_MS = 30 * MIN;

/** A driver counts as "at the pickup" within this distance (phone GPS and big resorts need some room). */
export const AT_PICKUP_KM = 1;
export const atPickup = (driver: { lat: number; lng: number }, pickup: { lat: number; lng: number }) => straightKm(driver, pickup) <= AT_PICKUP_KM;

export interface CharterTiming {
  pickupAt: number;
  tripType: TripType;
  /** Road km of one way (one and two-way). */
  km: number;
  /** Package length (half and whole day). */
  hours?: number;
  /** Two-way: when the driver brings the tourist back. */
  returnAt?: number;
}

/** Minutes a one-way leg of `km` keeps the driver busy (at least half an hour). */
const legMs = (km: number) => Math.max(30 * MIN, Math.ceil((km / KM_PER_HOUR) * 60) * MIN);

/** When a booked charter keeps its driver busy: from pickup to the end of the trip. */
export function charterBusy(c: CharterTiming): { start: number; end: number } {
  const start = c.pickupAt;
  switch (c.tripType) {
    case "one_way":
      return { start, end: start + legMs(c.km) };
    case "two_way":
      return { start, end: Math.max(start + legMs(c.km), c.returnAt ?? start) + legMs(c.km) };
    case "half_day":
    case "whole_day":
      return { start, end: start + (c.hours ?? (c.tripType === "half_day" ? 4 : 8)) * HOUR };
  }
}

/** Two busy windows clash when they are closer than the gap a driver needs between trips. */
export const busyClash = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end + CHARTER_GAP_MS && b.start < a.end + CHARTER_GAP_MS;

/**
 * Who is asked first for a booked charter: drivers with fewer upcoming booked rides, then the one who
 * last got a charter longest ago (never first), then the longest on Kadao. Every driver gets a turn.
 */
export function charterOrder<T extends { upcoming: number; lastCharterAt: number | null; joinedAt: number }>(drivers: readonly T[]): T[] {
  return [...drivers].sort((a, b) => a.upcoming - b.upcoming || (a.lastCharterAt ?? 0) - (b.lastCharterAt ?? 0) || a.joinedAt - b.joinedAt);
}

/**
 * The tourist may ask for a driver they rode with before (decided 2026-12-08): that driver is asked
 * first, and fair order follows if they pass or do not fit.
 */
export function requestedFirst<T extends { driver: { _id: string } }>(order: readonly T[], requestedId: string | undefined): T[] {
  const i = requestedId === undefined ? -1 : order.findIndex((c) => c.driver._id === requestedId);
  return i < 0 ? [...order] : [order[i]!, ...order.slice(0, i), ...order.slice(i + 1)];
}

/** How long a driver has to answer: the short window for a ride soon, longer for one booked ahead. */
export function charterAcceptWindowMs(pickupAt: number, now: number, queue: { acceptWindowSeconds: number; advanceAcceptMinutes: number }): number {
  return pickupAt - now > 3 * HOUR ? queue.advanceAcceptMinutes * MIN : queue.acceptWindowSeconds * 1000;
}

/**
 * The tourist cancels a booked charter a driver already accepted. Free (everything back) until
 * `freeCancelHours` before pickup; after that the driver keeps `lateCancelPercent` of the fare for the
 * time they blocked, Kadao keeps its booking fee, and the rest goes back to the tourist.
 */
export function charterCancellation(input: { pickupAt: number; now: number; fare: Centavos; bookingFee: Centavos }, rules: { freeCancelHours: number; lateCancelPercent: number }) {
  const free = input.now <= input.pickupAt - rules.freeCancelHours * HOUR;
  if (free) return { free, driverFee: 0, kadaoKeeps: 0, kept: 0 };
  const driverFee = Math.ceil((input.fare * rules.lateCancelPercent) / 100);
  return { free, driverFee, kadaoKeeps: input.bookingFee, kept: driverFee + input.bookingFee };
}

/** A driver who gives back a booked charter long before pickup is not counted against; close to it, it is. */
export const driverCancelCounts = (pickupAt: number | undefined, now: number, freeCancelHours: number) =>
  pickupAt === undefined || now > pickupAt - freeCancelHours * HOUR;
