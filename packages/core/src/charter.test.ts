import { describe, expect, it } from "vitest";

import { charterExtrasAmount, charterFare, DEFAULT_RATE_CARD, oneWayFare, quoteCharter, rateCardProblems, roadKm, RateCardError, townDistanceKm } from "./charter";
import { requestedFirst } from "./charterDispatch";
import { driverFeeShareOf } from "./sales";
import { pesos } from "./money";

const trike = DEFAULT_RATE_CARD.vehicles.tricycle;

describe("distance from town on a listing", () => {
  const center = { lat: 16.38886, lng: 119.89287 };
  it("is the estimated road distance in whole km", () => {
    // Casa Almarenzo, Patar Road: about 6 km in a straight line.
    expect(townDistanceKm(center, { lat: 16.360715, lng: 119.843929 }, 1.3)).toBe(8);
  });
  it("is 0, in town, under 1 km", () => {
    expect(townDistanceKm(center, { lat: 16.384925, lng: 119.891546 }, 1.3)).toBe(0);
  });
});

describe("private charter pricing", () => {
  it("one-way: base fare for the first km, then per km, never under the minimum, whole pesos", () => {
    expect(oneWayFare(trike, 1)).toBe(pesos(50));
    expect(oneWayFare(trike, 2)).toBe(pesos(50));
    expect(oneWayFare(trike, 10)).toBe(pesos(50 + 8 * 15));
    expect(oneWayFare(trike, 2.1)).toBe(pesos(52)); // ₱51.50 rounds up to ₱52
  });

  it("road km is the straight line times the road factor, rounded up to 0.1 km", () => {
    const a = { lat: 16.38886, lng: 119.89287 };
    const b = { lat: 16.301255, lng: 119.780459 };
    const km = roadKm(a, b, 1.3);
    expect(km).toBeGreaterThan(19);
    expect(km).toBeLessThan(21);
    expect(Math.round(km * 10)).toBe(km * 10);
  });

  it("two-way is both ways with free waiting; half and whole day are packages", () => {
    expect(charterFare(DEFAULT_RATE_CARD, "tricycle", "two_way", 10).fare).toBe(2 * oneWayFare(trike, 10));
    expect(charterFare(DEFAULT_RATE_CARD, "tricycle", "whole_day", 0)).toMatchObject({ fare: trike.wholeDay.price, terms: { hours: 8, includedKm: 60 } });
    expect(() => charterFare(DEFAULT_RATE_CARD, "car", "one_way", 10)).toThrow(RateCardError);
    expect(() => charterFare(DEFAULT_RATE_CARD, "tricycle", "one_way", 0)).toThrow(RateCardError);
  });

  it("the tourist pays fare + fee online; the driver is owed the fare and their part of the fee", () => {
    const q = quoteCharter(DEFAULT_RATE_CARD, "tricycle", "one_way", 10, { bookingFee: pesos(20), driverShareOfBookingFee: pesos(5) });
    expect(q).toMatchObject({ fare: pesos(170), total: pesos(190), driverShare: pesos(175), platformShare: pesos(15) });
    expect(driverFeeShareOf({ ...q, prepaid: true })).toBe(pesos(175));
    expect(driverFeeShareOf({ ...q, prepaid: false })).toBe(pesos(5));
  });

  it("Kadao's commission comes out of the driver's pay, never the tourist's price", () => {
    const q = quoteCharter(DEFAULT_RATE_CARD, "tricycle", "one_way", 10, { bookingFee: pesos(20), driverShareOfBookingFee: pesos(5), rideCommissionBps: 1000 });
    expect(q).toMatchObject({ fare: pesos(170), total: pesos(190), driverShare: pesos(158), platformShare: pesos(32) });
  });

  it("checks a rate card", () => {
    expect(rateCardProblems(DEFAULT_RATE_CARD)).toEqual([]);
    const bad = JSON.parse(JSON.stringify(DEFAULT_RATE_CARD)) as typeof DEFAULT_RATE_CARD;
    bad.roadFactor = 3;
    bad.vehicles.tricycle.halfDay.hours = 9;
    expect(rateCardProblems(bad)).toHaveLength(2);
  });

  it("charges exactly the per-km price (no extra peso from floating point)", () => {
    for (let tenths = 1; tenths <= 5000; tenths++) {
      const centavos = Math.max(5000, 5000 + Math.max(0, tenths - 20) * 150);
      expect(oneWayFare(trike, tenths / 10)).toBe(Math.ceil(centavos / 100) * 100);
    }
  });

  it("refuses a bookable vehicle without prices", () => {
    const free = JSON.parse(JSON.stringify(DEFAULT_RATE_CARD)) as typeof DEFAULT_RATE_CARD;
    Object.assign(free.vehicles.tricycle, { baseFare: 0, perKm: 0, minimumFare: 0 });
    expect(rateCardProblems(free)).toHaveLength(1);
  });

  it("extras: started hours of waiting (two-way) or overtime and started km (day tours), at the booked rates", () => {
    const twoWay = { tripType: "two_way" as const, waitingPerHour: pesos(100) };
    expect(charterExtrasAmount(twoWay, { waitingMinutes: 61, overtimeMinutes: 0, extraKm: 0 })).toBe(pesos(200));
    expect(() => charterExtrasAmount(twoWay, { waitingMinutes: 0, overtimeMinutes: 30, extraKm: 0 })).toThrow();
    const day = { tripType: "half_day" as const, overtimePerHour: pesos(150), extraKm: pesos(15) };
    expect(charterExtrasAmount(day, { waitingMinutes: 0, overtimeMinutes: 30, extraKm: 2.5 })).toBe(pesos(150 + 45));
    expect(() => charterExtrasAmount(day, { waitingMinutes: 10, overtimeMinutes: 0, extraKm: 0 })).toThrow();
    expect(() => charterExtrasAmount(day, { waitingMinutes: 0, overtimeMinutes: 0, extraKm: 0 })).toThrow();
    expect(() => charterExtrasAmount({ tripType: "one_way" as const }, { waitingMinutes: 0, overtimeMinutes: 60, extraKm: 0 })).toThrow();
  });
});

it("puts a driver the tourist asked for first, keeping fair order for the rest", () => {
  const order = [{ driver: { _id: "a" } }, { driver: { _id: "b" } }, { driver: { _id: "c" } }];
  expect(requestedFirst(order, "c").map((x) => x.driver._id)).toEqual(["c", "a", "b"]);
  expect(requestedFirst(order, undefined).map((x) => x.driver._id)).toEqual(["a", "b", "c"]);
  expect(requestedFirst(order, "gone").map((x) => x.driver._id)).toEqual(["a", "b", "c"]);
});
