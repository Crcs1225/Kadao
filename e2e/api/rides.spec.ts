import { expect, test } from "@playwright/test";
import type { Id } from "@kadao/backend/dataModel";

import { api, errorCode, retryKey, signIn, type Client } from "../lib/convex";
import { TENANT } from "../lib/env";

/**
 * Private charter rides (2026-12-07): Kadao's price, paid in full online before the ride, booked
 * ahead. Every booking made here is cancelled again, refunded to the payment method (never to credit,
 * so the demo tourist's credit does not grow run after run).
 */

const HOUR = 3_600_000;
type Trip = "one_way" | "two_way" | "half_day" | "whole_day";

async function quote(tourist: Client, tripType: Trip, to?: string) {
  const q = await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "tricycle", tripType, from: "terminal", ...(to ? { to } : {}) });
  if (!q || "unavailable" in q) throw new Error(`No ${tripType} price: ${JSON.stringify(q)}`);
  return q;
}

/** A dropoff the rate card can price from the terminal. */
async function somewhere(tourist: Client) {
  const prices = await tourist.query(api.rideRates.priceList, { tenantSlug: TENANT });
  const place = prices?.prices[0];
  if (!place) throw new Error("No ride places with prices on staging");
  return place.id;
}

async function book(tourist: Client, tripType: Trip, to?: string) {
  const q = await quote(tourist, tripType, to);
  const pickupAt = Date.now() + 3 * HOUR;
  const bookingId = await tourist.mutation(api.bookings.createCharter, {
    vehicle: "tricycle", tripType, from: "terminal", ...(to ? { to } : {}), pickupAt,
    ...(tripType === "two_way" ? { returnAt: pickupAt + 3 * HOUR } : {}),
    expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total },
    idempotencyKey: retryKey("e2e-ride"),
  });
  return { bookingId, q };
}

test.describe("rides (tourist)", () => {
  const made: Id<"bookings">[] = [];
  let tourist: Client;

  test.beforeAll(async () => {
    tourist = await signIn("tourist");
  });

  test.afterAll(async () => {
    for (const bookingId of made) {
      const booking = await tourist.query(api.bookings.get, { bookingId }).catch(() => null);
      if (booking && (booking.status === "pending_payment" || booking.status === "offering")) {
        await tourist.mutation(api.bookings.cancel, { bookingId, refundTo: "method" }).catch(() => undefined);
      }
    }
  });

  test("every trip type has a price; coming-soon vehicles do not", async () => {
    const to = await somewhere(tourist);
    const oneWay = await quote(tourist, "one_way", to);
    expect(oneWay.total).toBe(oneWay.fare + oneWay.bookingFee);
    expect((await quote(tourist, "two_way", to)).fare).toBe(2 * oneWay.fare);
    expect((await quote(tourist, "half_day")).terms.hours).toBeGreaterThan(0);
    expect((await quote(tourist, "whole_day")).terms.hours).toBeGreaterThan(0);
    const rates = await tourist.query(api.rideRates.current, { tenantSlug: TENANT });
    for (const vehicle of ["motorcycle", "car"] as const) {
      if (rates?.card.vehicles[vehicle].enabled) continue;
      expect(await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle, tripType: "half_day", from: "terminal" })).toEqual({ unavailable: "vehicle_coming_soon" });
    }
  });

  test("a ride must be booked ahead and at the price shown", async () => {
    const to = await somewhere(tourist);
    const q = await quote(tourist, "one_way", to);
    const expected = { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total };
    const attempt = (pickupAt: number, total = q.total) =>
      tourist.mutation(api.bookings.createCharter, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to, pickupAt, expected: { ...expected, total } }).then(() => "booked", errorCode);
    expect(await attempt(Date.now() + 10 * 60_000)).toBe("ride_too_soon");
    expect(await attempt(Date.now() + 3 * HOUR, q.total + 100)).toBe("ride_quote_changed");
  });

  test("book, pay in full, wait for a driver, cancel with a refund", async () => {
    const to = await somewhere(tourist);
    const { bookingId, q } = await book(tourist, "two_way", to);
    made.push(bookingId);
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "pending_payment", quote: { prepaid: true, total: q.total }, charter: { tripType: "two_way" } });

    const paid = await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash", idempotencyKey: retryKey("e2e-pay") });
    expect(paid).toMatchObject({ status: "paid" });
    // Offered to drivers at once, however far ahead, so a driver can plan their day.
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "offering", dispatchScheduled: false });

    await tourist.mutation(api.bookings.cancel, { bookingId, refundTo: "method" });
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "cancelled" });
  });

  test("an unpaid ride can be cancelled", async () => {
    const { bookingId } = await book(tourist, "half_day");
    made.push(bookingId);
    await tourist.mutation(api.bookings.cancel, { bookingId });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("cancelled");
  });
});

test.describe("QR payments (tourist + admin)", () => {
  test("a QR payment waits for the admin, who can reject it", async () => {
    const tourist = await signIn("tourist");
    const wallets = await tourist.query(api.manualPayments.options, {});
    test.skip(wallets.length === 0, "No GCash or Maya QR is set up on staging (Admin → QR Payments).");
    const admin = await signIn("admin");
    const { bookingId, q } = await book(tourist, "half_day");
    try {
      const reference = `E2E${Date.now()}`;
      const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: bookingId }, method: wallets[0]!.method, reference });
      expect(await tourist.query(api.manualPayments.forSubject, { subject: { kind: "booking", id: bookingId } })).toMatchObject({ status: "submitted", amount: q.total });
      // While the admin checks the wallet, the tourist cannot cancel or pay twice.
      expect(await tourist.mutation(api.bookings.cancel, { bookingId }).then(() => "cancelled", errorCode)).toBe("manual_payment_pending");

      const waiting = await admin.query(api.manualPayments.page, { status: "submitted", paginationOpts: { numItems: 50, cursor: null } });
      expect(waiting.page.some((row) => row._id === paymentId)).toBe(true);
      await admin.mutation(api.manualPayments.reject, { paymentId, reason: "Automated staging test: no money was sent." });
      expect(await tourist.query(api.manualPayments.forSubject, { subject: { kind: "booking", id: bookingId } })).toMatchObject({ status: "rejected" });
    } finally {
      await tourist.mutation(api.bookings.cancel, { bookingId }).catch(() => undefined);
    }
  });
});
