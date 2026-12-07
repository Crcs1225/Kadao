import { pesos } from "@kadao/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Settings that used to be hardcoded now come from the version in force (decided 2026-12-01). */

const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("one pass through the line, when the admin sets it, cancels a ride nobody takes after one pass", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  await admin.mutation(api.admin.createSettingsVersion, { effectiveFrom: today(), approvalRef: "TODA-AGR-2026-60", values: { "queue.maxOfferRounds": 1 } });
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
  const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  const { offer } = await driver.query(api.dispatch.driverHome, { onDate: today() });
  await driver.mutation(api.dispatch.respond, { offerId: offer!.offerId, accept: false });
  expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("cancelled");
});

it("the unpaid-bookings limit and the stay fee follow the settings and fee schedule in force", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  await admin.mutation(api.admin.createSettingsVersion, { effectiveFrom: today(), approvalRef: "KADAO-OPS-1", values: { "queue.maxUnpaidBookings": 1 } });
  const tourist = await signInAs(t, "tourist");
  await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
  await expect(tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null })).rejects.toThrow(/too_many_unpaid/);

  const superAdmin = await signInAs(t, "superadmin");
  const { version } = await superAdmin.mutation(api.fees.propose, {
    effectiveFrom: today(), reason: "Stay fee review",
    fees: { bookingFee: pesos(10), driverShareOfBookingFee: pesos(5), tourServiceFee: pesos(100), restaurantOrderFee: pesos(12), eventFee: pesos(20), stayFee: pesos(30) },
  });
  await superAdmin.mutation(api.fees.approve, { version });
  const s = await admin.query(api.admin.settings, { onDate: today() });
  expect(s.inForceSettings?.fees).toMatchObject({ bookingFee: pesos(10), restaurantOrderFee: pesos(12), eventFee: pesos(20), stayFee: pesos(30) });
});
