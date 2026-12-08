import { expect, it } from "vitest";

import { freshRidePoint, LOCATION_SEND, RIDE_LOCATION_FRESH_MS, shouldSendLocation, tripTrackingLeg } from "./tripTracking";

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

it("sends a GPS point only when the phone moved, with a heartbeat while it stands still", () => {
  const here = { lat: 16.38, lng: 119.89 };
  const near = { lat: 16.38005, lng: 119.89 }; // about 6 m
  const far = { lat: 16.381, lng: 119.89 }; // about 110 m
  const last = { ...here, at: 0 };
  expect(shouldSendLocation(null, here, 0)).toBe(true);
  expect(shouldSendLocation(last, far, LOCATION_SEND.minMs - 1)).toBe(false);
  expect(shouldSendLocation(last, far, LOCATION_SEND.minMs)).toBe(true);
  expect(shouldSendLocation(last, near, LOCATION_SEND.minMs)).toBe(false);
  expect(shouldSendLocation(last, near, LOCATION_SEND.heartbeatMs)).toBe(true);
  expect(LOCATION_SEND.heartbeatMs).toBeLessThan(RIDE_LOCATION_FRESH_MS);
});
