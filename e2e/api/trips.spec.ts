import { expect, test } from "@playwright/test";
import type { Id } from "@kadao/backend/dataModel";

import { api, errorCode, retryKey, signIn, waitFor, type Client } from "../lib/convex";
import { manilaDate, TENANT } from "../lib/env";
import { freeRoom } from "../lib/stays";

/**
 * A trip from booking to the end, with a demo driver: the booking is offered to the driver line, the
 * driver accepts, starts it with the tourist's trip code and ends it. Two kinds that are dispatched at
 * once: a tour package (cash to the driver) and a resort pick-up (a private ride paid by the resort).
 */

const TERMINAL_CODE = process.env.KADAO_E2E_TERMINAL_CODE ?? "BLN-T1";
const DRIVER = "driver01";
const home = (driver: Client) => driver.query(api.dispatch.driverHome, { onDate: manilaDate() });

/** Leave the demo driver free: finish or give back anything left from an earlier (failed) run. */
async function freeDriver(driver: Client, tourist: Client) {
  const now = await home(driver);
  if (now.offer) await driver.mutation(api.dispatch.respond, { offerId: now.offer.offerId, accept: false }).catch(() => undefined);
  const trip = now.trip;
  if (!trip) return;
  const bookingId = trip.bookingId as Id<"bookings">;
  const booking = await tourist.query(api.bookings.get, { bookingId }).catch(() => null);
  if (trip.status === "accepted" && booking) {
    await driver.mutation(api.dispatch.startTrip, { bookingId, tripCode: booking.tripCode, clientEventId: `${bookingId}:start` });
  }
  const cash = (trip.prepaid ? 0 : trip.fare) + (trip.overtime?.status === "confirmed" ? trip.overtime.amount : 0);
  await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end`, cashShown: cash });
}

/** Put the demo driver in the line (a driver leaves it after each trip). Checking in also offers waiting bookings. */
async function checkIn(driver: Client) {
  if ((await home(driver)).checkedIn) return;
  const result = await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL_CODE });
  expect(result?.code, "driver check-in").toBeUndefined();
}

/** Wait until this booking is offered to the demo driver (another checked-in driver may be asked first), accept and start it. */
async function acceptAndStart(driver: Client, tourist: Client, bookingId: Id<"bookings">) {
  const offer = await waitFor(async () => {
    await checkIn(driver);
    const { offer } = await home(driver);
    return offer?.bookingId === bookingId ? offer : null;
  }, `the offer for ${bookingId} to reach ${DRIVER}`);
  await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
  const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
  // A wrong code is refused and counted; the tourist's code starts the trip.
  const wrong = await driver.mutation(api.dispatch.startTrip, { bookingId, tripCode: "BLN-ZZZZ", clientEventId: `${bookingId}:wrong` });
  expect(wrong).toMatchObject({ wrongTripCode: { attemptsLeft: expect.any(Number) } });
  await driver.mutation(api.dispatch.startTrip, { bookingId, tripCode, clientEventId: `${bookingId}:start` });
  expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("in_progress");
  return offer;
}

/** End the trip, confirming the cash the app says to collect; returns that amount. */
async function finish(driver: Client, tourist: Client, bookingId: Id<"bookings">) {
  const trip = (await home(driver)).trip!;
  expect(trip.bookingId).toBe(bookingId);
  const cash = (trip.prepaid ? 0 : trip.fare) + (trip.overtime?.status === "confirmed" ? trip.overtime.amount : 0);
  await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end`, cashShown: cash });
  expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("completed");
  return cash;
}

test.describe("trips (tourist + driver)", () => {
  let tourist: Client;
  let driver: Client;

  test.beforeAll(async () => {
    [tourist, driver] = await Promise.all([signIn("tourist"), signIn(DRIVER)]);
    await freeDriver(driver, tourist);
    await checkIn(driver);
  });

  test.afterAll(async () => {
    await driver?.mutation(api.dispatch.checkOut, {}).catch(() => undefined);
  });

  test("a tour package goes to a driver; overtime the tourist accepts is added to the cash", async () => {
    const tours = await tourist.query(api.catalog.tours, { tenantSlug: TENANT });
    expect(tours.length).toBeGreaterThan(0);
    const bookingId = await tourist.mutation(api.tours.book, { tourId: tours[0]!._id, pickup: "Terminal", pickupAt: null });
    try {
      await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "maya", idempotencyKey: retryKey("e2e-tour") });
      const offer = await acceptAndStart(driver, tourist, bookingId);
      expect(offer).toMatchObject({ rotation: "tour", kind: "tour" });
      await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 61, extraStop: null });
      const overtime = (await tourist.query(api.bookings.get, { bookingId })).overtime;
      expect(overtime).toMatchObject({ status: "proposed" });
      await tourist.mutation(api.tours.respondOvertime, { bookingId, proposedAt: overtime!.proposedAt, accept: true });
      expect(await finish(driver, tourist, bookingId)).toBe(tours[0]!.price + overtime!.amount);
    } finally {
      const booking = await tourist.query(api.bookings.get, { bookingId }).catch(() => null);
      if (booking && (booking.status === "pending_payment" || booking.status === "offering")) await tourist.mutation(api.bookings.cancel, { bookingId, refundTo: "method" }).catch(() => undefined);
    }
  });

  test("a resort books a pick-up for its guest; the driver collects no cash", async () => {
    // A pick-up's stay cannot be cancelled afterwards, so each run uses up one room-night today:
    // look through the demo resorts for one that takes bookings and has a room free tonight.
    let found: { owner: Client; stayId: Id<"resortBookings"> } | undefined;
    for (const username of ["resort", "resort2", "resort3", "resort4"]) {
      const owner = await signIn(username).catch(() => null);
      const dashboard = owner ? await owner.query(api.resorts.dashboard, { onDate: manilaDate() }).catch(() => null) : null;
      const room = dashboard ? await freeRoom(tourist, dashboard.resort._id, dashboard.rooms, 0) : undefined;
      if (!owner || !dashboard || !room) continue;
      // The guest arrives today (a pick-up is only for the check-in day).
      const stayId = await tourist.mutation(api.resorts.request, { resortId: dashboard.resort._id, roomId: room._id, checkIn: manilaDate(), checkOut: manilaDate(1), idempotencyKey: retryKey("e2e-stay") })
        .catch((error: unknown) => { if (errorCode(error) === "inquiry_only" || errorCode(error) === "stay_sold_out") return null; throw error; });
      if (stayId) { found = { owner, stayId }; break; }
    }
    test.skip(!found, "No demo resort takes a booking for tonight on staging");
    const { owner, stayId } = found!;
    try {
      await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
      const bookingId = await owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId });
      const pickup = await tourist.query(api.bookings.get, { bookingId });
      expect(pickup).toMatchObject({ requestedByResort: true, quote: { prepaid: true }, charter: { tripType: "one_way" }, payment: { method: "resort" } });
      expect(await acceptAndStart(driver, tourist, bookingId)).toMatchObject({ prepaid: true });
      expect(await finish(driver, tourist, bookingId)).toBe(0);
    } finally {
      // Only cancellable if the pick-up was never booked (a pick-up's stay stays booked).
      await tourist.mutation(api.resorts.cancelStay, { resortBookingId: stayId }).catch(() => undefined);
    }
  });
});
