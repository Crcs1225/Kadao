import { describe, expect, it } from "vitest";

import { charterFare, DEFAULT_RATE_CARD, oneWayFare, quoteCharter, rateCardProblems, roadKm, RateCardError } from "./charter";
import { driverFeeShareOf } from "./sales";
import { pesos } from "./money";

const trike = DEFAULT_RATE_CARD.vehicles.tricycle;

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
});
