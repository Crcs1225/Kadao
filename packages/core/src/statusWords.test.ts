import { describe, expect, it } from "vitest";

import { eventWords, guideWords, orderWords, ownerEventWords, ownerOrderWords, pickupWords, type RideStatus, rideWords, STATUS_LABELS, stayWords } from "./statusWords";

const today = "2026-12-25";
const stay = { status: "confirmed" as const, checkIn: "2026-12-28", checkOut: "2026-12-30", done: false, answered: false, depositDue: false };
const tour = { status: "accepted" as const, date: "2026-12-28", feeUnpaid: false };

describe("booking status words (decided 2026-12-25)", () => {
  it("rides", () => {
    expect((["offering", "accepted", "in_progress", "completed"] as const).map((status) => rideWords({ status }).label)).toEqual(["Finding a driver", "Driver assigned", "On the trip", "Done"]);
    expect(rideWords({ status: "accepted", later: true })).toMatchObject({ label: "Driver assigned", phase: "upcoming" });
    expect(rideWords({ status: "offering", scheduled: true }).label).toBe("Scheduled");
  });

  it("guest pick-ups are on the way only once the trip started", () => {
    expect(pickupWords("accepted").label).toBe("Driver assigned");
    expect(pickupWords("in_progress").label).toBe("On the way");
  });

  it("orders say who cancelled, seen from each side, and older ones just say Cancelled", () => {
    const cancelled = (cancelledBy?: "customer" | "restaurant" | "kadao") => ({ status: "cancelled" as const, fulfillment: "pickup" as const, cancelledBy });
    expect([orderWords(cancelled("customer")), ownerOrderWords(cancelled("customer"))].map((w) => w.label)).toEqual(["Cancelled by you", "Cancelled by the customer"]);
    expect([orderWords(cancelled("restaurant")), ownerOrderWords(cancelled("restaurant"))].map((w) => w.label)).toEqual(["Cancelled by the restaurant", "Cancelled by you"]);
    expect([orderWords(cancelled("kadao")), ownerOrderWords(cancelled())].map((w) => w.label)).toEqual(["Cancelled by Kadao", "Cancelled"]);
  });

  it("orders: no-show depends on how the food was to be had", () => {
    expect(orderWords({ status: "no_show", fulfillment: "pickup" }).label).toBe("Not picked up");
    expect(orderWords({ status: "no_show", fulfillment: "dine_in" }).label).toBe("No-show");
    expect((["confirmed", "served", "declined", "expired"] as const).map((status) => orderWords({ status, fulfillment: "dine_in" }).label)).toEqual(["Confirmed", "Done", "Declined · refunded", "Not answered · refunded"]);
    expect(ownerOrderWords({ status: "requested", fulfillment: "dine_in" }).label).toBe("Waiting for you");
  });

  it("events stay Accepted until they are over; for the place, until it marks them done", () => {
    expect(eventWords({ status: "accepted", date: "2026-12-28", completed: false }, today).label).toBe("Accepted");
    expect(eventWords({ status: "accepted", date: "2026-12-20", completed: false }, today).label).toBe("Done");
    expect(ownerEventWords({ status: "accepted", completed: false }).label).toBe("Accepted");
    expect(eventWords({ status: "requested", date: "2026-12-20", completed: false }, today).label).toBe("Not answered");
  });

  it("guide tours are Confirmed once the fee is paid", () => {
    expect(guideWords(tour, today)).toMatchObject({ label: "Confirmed", phase: "upcoming" });
    expect(guideWords({ ...tour, date: today }, today)).toMatchObject({ label: "Confirmed", phase: "active" });
    expect(guideWords({ ...tour, feeUnpaid: true }, today).label).toBe("Fee to pay");
    expect(guideWords({ ...tour, status: "completed" }, today).label).toBe("Done");
    expect(guideWords({ ...tour, status: "declined", closedBy: "no_answer" }, today).label).toBe("Not answered");
  });

  it("stays follow their dates", () => {
    expect(stayWords(stay, today).label).toBe("Confirmed");
    expect(stayWords({ ...stay, checkIn: today }, today).label).toBe("Checked in");
    expect(stayWords({ ...stay, done: true }, today).label).toBe("Stayed");
    expect(stayWords({ ...stay, depositDue: true }, today).label).toBe("Waiting for your deposit");
  });

  it("an unknown status reads as words, never as a code", () => {
    expect(rideWords({ status: "some_new_state" as RideStatus }).label).toBe("Some new state");
    expect(STATUS_LABELS.some((label) => label.includes("_"))).toBe(false);
  });
});
