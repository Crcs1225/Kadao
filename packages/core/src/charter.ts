import type { Centavos } from "./money";
import { pesos } from "./money";

/**
 * Private charter rides ("arkila", decided 2026-12-07). Kadao sets its own prices (TODA fares are only
 * a reference); drivers are independent operators under contract with Kadao. Every ride is private:
 * the driver takes no other passenger on the way, and a breach by either side breaks the terms.
 *
 * Trip types:
 * - one_way: pickup to drop-off, priced by road distance;
 * - two_way: there and back with the same driver, who waits (free up to `waitingFreeMinutes`);
 * - half_day / whole_day: the vehicle and driver for a block of hours, up to `includedKm`.
 *
 * Extras beyond what was booked (waiting, overtime, extra km) are agreed on the spot and paid in cash
 * to the driver, only once the tourist confirms them in the app.
 */

/** Road vehicles, priced by the rate card. */
export type LandVehicle = "tricycle" | "motorcycle" | "car";
/**
 * A boat (decided 2026-12-13) is booked only to a spot or on a suggested route labelled for boats, from that place's
 * boat landing, at the fixed price set on the spot or route (not the rate card).
 */
export type VehicleType = LandVehicle | "boat";
export type TripType = "one_way" | "two_way" | "half_day" | "whole_day";

/** The road vehicles tourists choose from (boats are booked from a boat spot or route). */
export const VEHICLE_TYPES: readonly LandVehicle[] = ["tricycle", "motorcycle", "car"];
export const TRIP_TYPES: readonly TripType[] = ["one_way", "two_way", "half_day", "whole_day"];
export const MAX_CHARTER_RETURN_HOURS = 16;
export const VEHICLE_LABEL: Record<VehicleType, string> = { tricycle: "Tricycle", motorcycle: "Motorcycle", car: "Car", boat: "Boat" };
export const TRIP_LABEL: Record<TripType, string> = { one_way: "One-way", two_way: "Two-way", half_day: "Half-day tour", whole_day: "Whole-day tour" };

export interface TimePackage {
  price: Centavos;
  hours: number;
  /** Kilometres included in the package. */
  includedKm: number;
}

export interface VehicleRates {
  /** Bookable now. A disabled vehicle is shown as "coming soon". */
  enabled: boolean;
  seats: number;
  /** Covers the first `baseKm` kilometres. */
  baseFare: Centavos;
  baseKm: number;
  /** Per kilometre after `baseKm` (centavos). */
  perKm: Centavos;
  minimumFare: Centavos;
  /** Two-way: the driver waits this long for free. */
  waitingFreeMinutes: number;
  /** Two-way: per started hour of waiting beyond the free time (cash, once the tourist confirms). */
  waitingPerHour: Centavos;
  halfDay: TimePackage;
  wholeDay: TimePackage;
  /** Half and whole day: per started hour past the package. */
  overtimePerHour: Centavos;
  /** Half and whole day: per kilometre past the included distance. */
  extraKm: Centavos;
}

export interface RateCard {
  /** Road distance ≈ straight-line distance × this factor (roads wind; 1.0–2.0). */
  roadFactor: number;
  /** Rides are booked at least this long ahead (no "ride now" while payments are confirmed by hand). */
  minLeadMinutes: number;
  /** Rides can be booked up to this many days ahead. */
  bookAheadDays: number;
  vehicles: Record<LandVehicle, VehicleRates>;
}

/**
 * Starting prices (decided 2026-12-07: tricycles first; motorcycles and cars shown as "coming soon").
 * The Super Admin changes every number on the Ride Rates page; each change is a new version.
 */
export const DEFAULT_RATE_CARD: RateCard = {
  roadFactor: 1.3,
  minLeadMinutes: 120,
  bookAheadDays: 14,
  vehicles: {
    tricycle: {
      enabled: true, seats: 4, baseFare: pesos(50), baseKm: 2, perKm: pesos(15), minimumFare: pesos(50),
      waitingFreeMinutes: 120, waitingPerHour: pesos(100),
      halfDay: { price: pesos(800), hours: 4, includedKm: 30 }, wholeDay: { price: pesos(1500), hours: 8, includedKm: 60 },
      overtimePerHour: pesos(150), extraKm: pesos(15),
    },
    motorcycle: {
      enabled: false, seats: 1, baseFare: pesos(40), baseKm: 2, perKm: pesos(10), minimumFare: pesos(40),
      waitingFreeMinutes: 120, waitingPerHour: pesos(80),
      halfDay: { price: pesos(500), hours: 4, includedKm: 40 }, wholeDay: { price: pesos(900), hours: 8, includedKm: 80 },
      overtimePerHour: pesos(100), extraKm: pesos(10),
    },
    car: {
      enabled: false, seats: 4, baseFare: pesos(150), baseKm: 3, perKm: pesos(25), minimumFare: pesos(150),
      waitingFreeMinutes: 120, waitingPerHour: pesos(200),
      halfDay: { price: pesos(2000), hours: 4, includedKm: 60 }, wholeDay: { price: pesos(3500), hours: 8, includedKm: 120 },
      overtimePerHour: pesos(300), extraKm: pesos(25),
    },
  },
};

export class RateCardError extends Error {}

/** Checks a rate card a Super Admin sends; returns the problems (empty when valid). */
export function rateCardProblems(card: RateCard): string[] {
  const problems: string[] = [];
  const int = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!(card.roadFactor >= 1 && card.roadFactor <= 2)) problems.push("Road factor must be between 1 and 2.");
  if (!int(card.minLeadMinutes) || card.minLeadMinutes > 24 * 60) problems.push("Book-ahead time must be 0 to 1,440 minutes.");
  if (!int(card.bookAheadDays) || card.bookAheadDays < 1 || card.bookAheadDays > 90) problems.push("Booking window must be 1 to 90 days.");
  if (!VEHICLE_TYPES.some((type) => card.vehicles[type].enabled)) problems.push("Turn on at least one vehicle.");
  for (const type of VEHICLE_TYPES) {
    const r = card.vehicles[type];
    const label = VEHICLE_LABEL[type];
    const money = [r.baseFare, r.perKm, r.minimumFare, r.waitingPerHour, r.halfDay.price, r.wholeDay.price, r.overtimePerHour, r.extraKm];
    if (!money.every((m) => int(m) && m <= pesos(100_000))) problems.push(`${label}: prices must be whole centavos up to ₱100,000.`);
    // A bookable vehicle with no price would give free rides.
    if (r.enabled && !(r.minimumFare > 0 && r.halfDay.price > 0 && r.wholeDay.price > 0)) problems.push(`${label}: set a minimum fare and day-tour prices above ₱0.`);
    if (!int(r.seats) || r.seats < 1 || r.seats > 20) problems.push(`${label}: seats must be 1 to 20.`);
    if (!(r.baseKm >= 0 && r.baseKm <= 50)) problems.push(`${label}: base distance must be 0 to 50 km.`);
    if (!int(r.waitingFreeMinutes) || r.waitingFreeMinutes > 24 * 60) problems.push(`${label}: free waiting must be 0 to 1,440 minutes.`);
    for (const [name, p] of [["Half day", r.halfDay], ["Whole day", r.wholeDay]] as const) {
      if (!(int(p.hours) && p.hours >= 1 && p.hours <= 24 && int(p.includedKm) && p.includedKm <= 1000)) problems.push(`${label}: ${name.toLowerCase()} hours (1–24) and km (0–1,000) are whole numbers.`);
    }
    if (r.halfDay.hours >= r.wholeDay.hours) problems.push(`${label}: a whole day must be longer than a half day.`);
  }
  return problems;
}

const EARTH_KM = 6371;

/** Straight-line distance in km between two points. */
export function straightKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/** Road distance used for pricing: straight line × road factor, rounded up to 0.1 km. */
export function roadKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }, roadFactor: number): number {
  return Math.ceil(straightKm(a, b) * roadFactor * 10) / 10;
}

/** Estimated road distance from the town center for a listing, in whole km; 0 means in town (under 1 km). */
export function townDistanceKm(center: { lat: number; lng: number }, place: { lat: number; lng: number }, roadFactor: number): number {
  const km = straightKm(center, place) * roadFactor;
  return km < 1 ? 0 : Math.round(km);
}

/** Rounded up to the whole peso, so prices read cleanly. */
const wholePeso = (c: Centavos): Centavos => Math.ceil(c / 100) * 100;

/** One-way fare for `km` road kilometres. */
export function oneWayFare(r: VehicleRates, km: number): Centavos {
  // Drop floating-point noise before rounding up: 8.8 km − 2 km is 6.800000000000001 in floating point, which added a peso.
  return wholePeso(Math.max(r.minimumFare, r.baseFare + Math.round(Math.max(0, km - r.baseKm) * r.perKm * 100) / 100));
}

export interface CharterTerms {
  /** Road km priced (one and two-way), or 0 for time packages. */
  km: number;
  /** Package length (half and whole day). */
  hours?: number;
  includedKm?: number;
  /** Two-way: free waiting before the way back. */
  waitingFreeMinutes?: number;
  waitingPerHour?: Centavos;
  overtimePerHour?: Centavos;
  extraKm?: Centavos;
}

/** The driver's fare for a charter, and the terms the tourist sees (what the price covers). */
export function charterFare(card: RateCard, vehicle: LandVehicle, trip: TripType, km: number): { fare: Centavos; terms: CharterTerms } {
  const r = card.vehicles[vehicle];
  if (!r.enabled) throw new RateCardError(`${VEHICLE_LABEL[vehicle]} rides are not available yet`);
  if ((trip === "one_way" || trip === "two_way") && !(km > 0 && km <= 500)) throw new RateCardError("Pick two different places");
  switch (trip) {
    case "one_way":
      return { fare: oneWayFare(r, km), terms: { km } };
    case "two_way":
      return { fare: 2 * oneWayFare(r, km), terms: { km, waitingFreeMinutes: r.waitingFreeMinutes, waitingPerHour: r.waitingPerHour } };
    case "half_day":
    case "whole_day": {
      const p = trip === "half_day" ? r.halfDay : r.wholeDay;
      return { fare: p.price, terms: { km: 0, hours: p.hours, includedKm: p.includedKm, overtimePerHour: r.overtimePerHour, extraKm: r.extraKm } };
    }
  }
}

export interface CharterQuote {
  fare: Centavos;
  bookingFee: Centavos;
  total: Centavos;
  /** What the driver is paid (weekly, by Kadao): the fare less Kadao's commission, plus their part of the booking fee. */
  driverShare: Centavos;
  platformShare: Centavos;
  terms: CharterTerms;
}

/** Kadao's commission on a fare (rounded up to the centavo, so it always covers the gateway's percent). */
export const rideCommission = (fare: Centavos, bps: number): Centavos => Math.ceil((fare * bps) / 10_000);

/**
 * The full price, paid online to Kadao before the ride (decided 2026-12-07). The tourist pays the fare
 * plus the booking fee; Kadao keeps its part of the fee and its commission on the fare, and pays the
 * driver the rest.
 */
export type CharterFees = { bookingFee: Centavos; driverShareOfBookingFee: Centavos; rideCommissionBps?: number };

/** Splits a fare and Kadao's booking fee between the driver and Kadao. */
export function quoteFare(fare: Centavos, terms: CharterTerms, fees: CharterFees): CharterQuote {
  const driverShareOfFee = Math.min(fees.driverShareOfBookingFee, fees.bookingFee);
  const commission = rideCommission(fare, fees.rideCommissionBps ?? 0);
  return {
    fare, bookingFee: fees.bookingFee, total: fare + fees.bookingFee,
    driverShare: fare - commission + driverShareOfFee, platformShare: fees.bookingFee - driverShareOfFee + commission, terms,
  };
}

export function quoteCharter(card: RateCard, vehicle: LandVehicle, trip: TripType, km: number, fees: CharterFees): CharterQuote {
  const { fare, terms } = charterFare(card, vehicle, trip, km);
  return quoteFare(fare, terms, fees);
}

/** A spot or suggested route labelled for boats: its fixed boat price and where the boat leaves from. */
export interface BoatOffer {
  fare: Centavos;
  landing: string;
  landingLat: number;
  landingLng: number;
}

/** The boat offer of a spot or route, or null when it is not labelled for boats (every part must be set). */
export function boatOffer(place: { boatFare?: number | null; boatLanding?: string; boatLandingLat?: number; boatLandingLng?: number }): BoatOffer | null {
  const { boatFare, boatLanding, boatLandingLat, boatLandingLng } = place;
  if (typeof boatFare !== "number" || !(boatFare > 0) || !boatLanding?.trim() || typeof boatLandingLat !== "number" || typeof boatLandingLng !== "number") return null;
  return { fare: boatFare, landing: boatLanding.trim(), landingLat: boatLandingLat, landingLng: boatLandingLng };
}

/**
 * A boat trip at the fixed price: to a spot and back (two-way, the boat waits while you visit), or a suggested route
 * for its hours. No waiting, overtime or km extras: anything else is agreed with the operator.
 */
export function quoteBoat(offer: BoatOffer, trip: { kind: "spot" } | { kind: "route"; hours: number }, fees: CharterFees): CharterQuote {
  return quoteFare(offer.fare, trip.kind === "route" ? { km: 0, hours: trip.hours } : { km: 0 }, fees);
}

/** What the driver asks for on the spot, beyond what was booked. */
export interface CharterExtrasInput {
  /** Two-way: minutes waited beyond the free waiting time. */
  waitingMinutes: number;
  /** Half and whole day: minutes past the package hours. */
  overtimeMinutes: number;
  /** Half and whole day: kilometres past the included distance. */
  extraKm: number;
}

export class CharterExtrasError extends Error {}

/**
 * The cash a driver may ask for extras on a charter, at the rates saved with the booking: each started
 * hour of waiting (two-way) or overtime (half and whole day), and each started kilometre past the
 * included distance. Paid in cash to the driver, only once the tourist confirms in the app.
 */
export function charterExtrasAmount(
  charter: { tripType: TripType; waitingPerHour?: Centavos; overtimePerHour?: Centavos; extraKm?: Centavos },
  input: CharterExtrasInput,
): Centavos {
  const { waitingMinutes, overtimeMinutes, extraKm } = input;
  const whole = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;
  if (!whole(waitingMinutes, 12 * 60) || !whole(overtimeMinutes, 12 * 60) || !whole(extraKm, 300)) throw new CharterExtrasError("Out of range");
  const dayTour = charter.tripType === "half_day" || charter.tripType === "whole_day";
  if (waitingMinutes > 0 && charter.tripType !== "two_way") throw new CharterExtrasError("Waiting is charged on two-way rides only");
  if ((overtimeMinutes > 0 || extraKm > 0) && !dayTour) throw new CharterExtrasError("Overtime and extra km are charged on day tours only");
  const amount = Math.ceil(waitingMinutes / 60) * (charter.waitingPerHour ?? 0)
    + Math.ceil(overtimeMinutes / 60) * (charter.overtimePerHour ?? 0)
    + Math.ceil(extraKm) * (charter.extraKm ?? 0);
  if (amount <= 0) throw new CharterExtrasError("Nothing to charge");
  return amount;
}

/**
 * Kadao's old tour packages are suggested routes now (decided 2026-12-11): each is booked as a half-day ride when it
 * fits in one, otherwise as a whole-day ride.
 */
export const routeTrip = (durationHours: number, halfDayHours = 4): "half_day" | "whole_day" => (durationHours <= halfDayHours ? "half_day" : "whole_day");
