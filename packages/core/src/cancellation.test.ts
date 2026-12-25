import { describe, expect, it } from "vitest";

import { BOOKING_SERVICES, CANCELLATION, customerMayCancel, partnerMayCancel } from "./cancellation";

const today = "2027-01-10";
const HOUR = 3_600_000;

describe("one cancellation table", () => {
  it("has rules people can read for every kind of booking", () => {
    for (const s of BOOKING_SERVICES) expect(CANCELLATION[s].rules.length).toBeGreaterThan(0);
  });

  it("stays: the guest until check-in and before paying; the place until check-in once confirmed", () => {
    const stay = { status: "confirmed", checkIn: "2027-01-12", completed: false, paid: false, depositMissing: false, pickupBooked: false };
    expect(customerMayCancel.stay(stay, today)).toBe(true);
    expect(customerMayCancel.stay({ ...stay, paid: true }, today)).toBe(false);
    expect(customerMayCancel.stay({ ...stay, pickupBooked: true }, today)).toBe(false);
    expect(customerMayCancel.stay({ ...stay, checkIn: "2027-01-09" }, today)).toBe(false);
    expect(partnerMayCancel.stay(stay, today)).toBe(true);
    expect(partnerMayCancel.stay({ ...stay, status: "requested" }, today)).toBe(false);
    expect(partnerMayCancel.stay({ ...stay, completed: true }, today)).toBe(false);
    // After the check-in day: only a stay whose deposit was never paid.
    expect(partnerMayCancel.stay({ ...stay, checkIn: "2026-01-01" }, today)).toBe(false);
    expect(partnerMayCancel.stay({ ...stay, checkIn: "2026-01-01", depositMissing: true }, today)).toBe(true);
  });

  it("orders: the customer until cooking; the restaurant from accepting until served, only when paid", () => {
    for (const status of ["requested", "confirmed", "preparing"]) expect(customerMayCancel.order({ status })).toBe(true);
    for (const status of ["cooking", "ready", "served"]) expect(customerMayCancel.order({ status })).toBe(false);
    expect(partnerMayCancel.order({ status: "cooking", paid: true })).toBe(true);
    expect(partnerMayCancel.order({ status: "requested", paid: true })).toBe(false);
    expect(partnerMayCancel.order({ status: "confirmed", paid: false })).toBe(false);
  });

  it("events: the customer before paying; the place once accepted, until done", () => {
    expect(customerMayCancel.event({ status: "accepted", paid: false, completed: false })).toBe(true);
    expect(customerMayCancel.event({ status: "accepted", paid: true, completed: false })).toBe(false);
    expect(partnerMayCancel.event({ status: "accepted", completed: false })).toBe(true);
    expect(partnerMayCancel.event({ status: "accepted", completed: true })).toBe(false);
  });

  it("guides: both sides until the tour starts", () => {
    const now = Date.parse("2027-01-10T08:00:00+08:00");
    const tour = { status: "accepted", date: today, startsAt: now + HOUR };
    expect(customerMayCancel.guide(tour, now, today)).toBe(true);
    expect(partnerMayCancel.guide(tour, now)).toBe(true);
    expect(customerMayCancel.guide({ ...tour, startsAt: now - HOUR }, now, today)).toBe(false);
    expect(partnerMayCancel.guide({ ...tour, startsAt: now - HOUR }, now)).toBe(false);
    expect(customerMayCancel.guide({ status: "requested", date: "2027-01-09", startsAt: 0 }, now, today)).toBe(false);
    expect(partnerMayCancel.guide({ ...tour, status: "requested" }, now)).toBe(false);
  });
});
