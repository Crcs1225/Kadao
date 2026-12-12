import { describe, expect, it } from "vitest";

import {
  freshRidePoint, RIDE_LOCATION_FRESH_MS, RIDE_LOCATION_HEARTBEAT_MS, RIDE_LOCATION_UPLOAD_MS,
  estimateDriveMinutes, shouldPublishRidePoint, shouldStoreRidePoint, tripTrackingLeg,
} from "./tripTracking";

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
it("limits moving uploads and sends a slower heartbeat while stationary", () => {
  const previous = { lat: 16.38, lng: 119.89, at: 100_000 };
  const moving = { lat: 16.381, lng: 119.89 };
  const jitter = { lat: 16.3801, lng: 119.89 };
  expect(shouldPublishRidePoint(null, moving, previous.at)).toBe(true);
  expect(shouldPublishRidePoint(previous, moving, previous.at + RIDE_LOCATION_UPLOAD_MS - 1)).toBe(false);
  expect(shouldPublishRidePoint(previous, moving, previous.at + RIDE_LOCATION_UPLOAD_MS)).toBe(true);
  expect(shouldPublishRidePoint(previous, jitter, previous.at + RIDE_LOCATION_HEARTBEAT_MS - 1)).toBe(false);
  expect(shouldPublishRidePoint(previous, jitter, previous.at + RIDE_LOCATION_HEARTBEAT_MS)).toBe(true);
});

describe("server location throttle", () => {
  const point = { lat: 16.38, lng: 119.89 };
  const current = { ...point, sessionId: "a", updatedAt: 1_000_000 };

  it("does not let a new session id bypass the upload interval", () => {
    expect(shouldStoreRidePoint(current, "b", point, current.updatedAt + 1_000)).toBe(false);
    expect(shouldStoreRidePoint(current, "b", point, current.updatedAt + RIDE_LOCATION_UPLOAD_MS)).toBe(true);
  });

  it("accepts a heartbeat that arrives a little early", () => {
    expect(shouldStoreRidePoint(current, "a", point, current.updatedAt + RIDE_LOCATION_HEARTBEAT_MS - 2_000)).toBe(true);
  });

  it("estimates at least one minute of driving", () => {
    expect(estimateDriveMinutes(point, point)).toBe(1);
    expect(estimateDriveMinutes(point, { lat: 16.47, lng: 119.89 })).toBe(34);
  });
});
