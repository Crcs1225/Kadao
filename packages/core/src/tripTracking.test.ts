import { expect, it } from "vitest";

import { freshRidePoint, RIDE_LOCATION_FRESH_MS, tripTrackingLeg } from "./tripTracking";

it("switches from the driver approaching pickup to a fresh device position toward the destination", () => {
  const now = 100_000;
  const pickup = { lat: 16.38, lng: 119.89 };
  const destination = { lat: 16.31, lng: 119.78 };
  const driver = { lat: 16.37, lng: 119.88 };
  const passenger = { lat: 16.36, lng: 119.87 };
  const fresh = freshRidePoint(passenger, now - 1_000, now);
  const stale = freshRidePoint(passenger, now - RIDE_LOCATION_FRESH_MS, now);

  expect(tripTrackingLeg("accepted", pickup, destination, driver, fresh).direction).toEqual([driver, pickup]);
  expect(tripTrackingLeg("in_progress", pickup, destination, driver, fresh).direction).toEqual([passenger, destination]);
  expect(tripTrackingLeg("in_progress", pickup, destination, driver, stale).direction).toEqual([driver, destination]);
});
