import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

const HOUR = 60 * 60 * 1000;
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).buffer;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** Production without a gateway: no demo charges, the Super Admin's GCash QR is set up. */
async function qrTown() {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");
  const qrId = await superAdmin.action(api.media.upload, { purpose: "payment_qr", mime: "image/png", bytes: PNG });
  await superAdmin.mutation(api.manualPayments.setAccount, { method: "gcash", qrId, accountName: "Kadao Travel", accountNumber: "0917 123 4567" });
  // Demo logins need demo mode: sign everyone in first.
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const owner = await signInAs(t, "resort");
  vi.stubEnv("DEMO_MODE", undefined);
  return { t, superAdmin, tourist, admin, owner };
}

async function bookRide(tourist: Awaited<ReturnType<typeof signInAs>>) {
  return await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: Date.now() + 3 * HOUR });
}

describe("manual QR payments", () => {
  it("only the Super Admin sets the QR codes; customers see them", async () => {
    const { admin, tourist } = await qrTown();
    await expect(admin.mutation(api.manualPayments.setAccount, { method: "maya", accountName: "Kadao", accountNumber: "09171234567" })).rejects.toThrow(/forbidden/);
    expect(await tourist.query(api.manualPayments.options, {})).toMatchObject([{ method: "gcash", accountName: "Kadao Travel", accountNumber: "09171234567" }]);
  });

  it("rejects a reviewed payment if the amount or receiving account changed before submission", async () => {
    const { superAdmin, tourist } = await qrTown();
    const bookingId = await bookRide(tourist);
    const subject = { kind: "booking" as const, id: bookingId };
    const booking = await tourist.query(api.bookings.get, { bookingId });
    const [original] = await tourist.query(api.manualPayments.options, {});
    const payment = { subject, method: "gcash" as const, reference: "5012 345 678901" };

    await expect(tourist.mutation(api.manualPayments.submit, {
      ...payment, expected: { amount: booking.quote.bookingFee + 1, accountVersion: original!.version },
    })).rejects.toThrow(/manual_payment_review_changed/);
    await superAdmin.mutation(api.manualPayments.setAccount, {
      method: "gcash", accountName: "Kadao Travel", accountNumber: "09171234568",
    });
    await expect(tourist.mutation(api.manualPayments.submit, {
      ...payment, expected: { amount: booking.quote.bookingFee, accountVersion: original!.version },
    })).rejects.toThrow(/manual_payment_review_changed/);
    expect(await tourist.query(api.manualPayments.forSubject, { subject })).toBeNull();

    const [current] = await tourist.query(api.manualPayments.options, {});
    await tourist.mutation(api.manualPayments.submit, {
      ...payment, expected: { amount: booking.quote.bookingFee, accountVersion: current!.version },
    });
    expect(await tourist.query(api.manualPayments.forSubject, { subject })).toMatchObject({ status: "submitted" });
  });

  it("a ride paid by QR waits for the admin, then is paid and dispatched like a gateway payment", async () => {
    const { tourist, admin } = await qrTown();
    const bookingId = await bookRide(tourist);
    const subject = { kind: "booking" as const, id: bookingId };

    // No gateway: the demo checkout is closed.
    await expect(tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" })).rejects.toThrow(/payment_provider_unavailable/);
    await expect(tourist.mutation(api.manualPayments.submit, { subject, method: "maya", reference: "1234567890" })).rejects.toThrow(/manual_payments_unavailable/);
    await expect(tourist.mutation(api.manualPayments.submit, { subject, method: "gcash", reference: "x" })).rejects.toThrow(/invalid_payment_reference/);

    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject, method: "gcash", reference: "5012 345 678901" });
    const booking = await tourist.query(api.bookings.get, { bookingId });
    expect(booking.status).toBe("pending_payment");
    expect(await tourist.query(api.manualPayments.forSubject, { subject })).toMatchObject({ status: "submitted", amount: booking.quote.bookingFee, reference: "5012 345 678901" });
    // One at a time, and the booking cannot be cancelled while the admin checks the money.
    await expect(tourist.mutation(api.manualPayments.submit, { subject, method: "gcash", reference: "999999999" })).rejects.toThrow(/manual_payment_pending/);
    await expect(tourist.mutation(api.bookings.cancel, { bookingId })).rejects.toThrow(/manual_payment_pending/);
    // Customers cannot confirm their own payment.
    await expect(tourist.mutation(api.manualPayments.confirm, { paymentId })).rejects.toThrow(/forbidden/);

    const waiting = await admin.query(api.manualPayments.page, { status: "submitted", paginationOpts: { numItems: 10, cursor: null } });
    expect(waiting.page).toMatchObject([{ _id: paymentId, methodName: "GCash", reference: "5012 345 678901", what: expect.stringMatching(/^Ride /) }]);

    await admin.mutation(api.manualPayments.confirm, { paymentId });
    await expect(admin.mutation(api.manualPayments.confirm, { paymentId })).rejects.toThrow(/payment_already_reviewed/);
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({
      status: "offering", dispatchScheduled: true, payment: { method: "gcash", reference: "QR-GCASH-5012 345 678901" },
    });

    // The same wallet reference cannot pay a second booking.
    const second = await bookRide(tourist);
    await expect(tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: second }, method: "gcash", reference: "5012 345 678901" })).rejects.toThrow(/payment_reference_used/);
  });

  it("a rejected payment tells the customer why, and they can send again", async () => {
    const { tourist, admin } = await qrTown();
    const bookingId = await bookRide(tourist);
    const subject = { kind: "booking" as const, id: bookingId };
    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject, method: "gcash", reference: "1111111111" });
    await expect(admin.mutation(api.manualPayments.reject, { paymentId, reason: "" })).rejects.toThrow(/invalid_reason/);
    await admin.mutation(api.manualPayments.reject, { paymentId, reason: "No payment with this reference." });
    expect(await tourist.query(api.manualPayments.forSubject, { subject })).toMatchObject({ status: "rejected", reason: "No payment with this reference." });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("pending_payment");
    // A rejected reference is free to use again (the customer may have typed it wrong).
    await tourist.mutation(api.manualPayments.submit, { subject, method: "gcash", reference: "1111111111" });
  });

  it("a stay deposit paid by QR is held for the place; an unpaid confirmed stay is freed after 24 hours", async () => {
    const { t, tourist, owner, admin } = await qrTown();
    const dash = await owner.query(api.resorts.dashboard, { onDate: localDate(Date.now()) });
    const room = dash.rooms[0]!;
    const request = (days: number) => tourist.mutation(api.resorts.request, {
      resortId: dash.resort._id, roomId: room._id, checkIn: localDate(Date.now() + days * 24 * HOUR), checkOut: localDate(Date.now() + (days + 1) * 24 * HOUR),
    });
    const paidStay = await request(3);
    const unpaidStay = await request(5);
    await owner.mutation(api.resorts.respond, { resortBookingId: paidStay, confirm: true });
    await owner.mutation(api.resorts.respond, { resortBookingId: unpaidStay, confirm: true });
    expect((await tourist.query(api.resorts.getStay, { resortBookingId: paidStay })).payBy).toBeGreaterThan(Date.now() + 23 * HOUR);

    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "stay", id: paidStay }, method: "gcash", reference: "2222222222" });
    vi.useFakeTimers({ now: Date.now() + 25 * HOUR, toFake: ["Date"] });
    // Sent in time: it waits for the admin; the other stay was never paid and is cancelled.
    await t.mutation(internal.resorts.expireUnpaidStay, { resortBookingId: paidStay });
    await t.mutation(internal.resorts.expireUnpaidStay, { resortBookingId: unpaidStay });
    expect((await tourist.query(api.resorts.getStay, { resortBookingId: unpaidStay })).status).toBe("cancelled");
    expect((await tourist.query(api.resorts.getStay, { resortBookingId: paidStay })).status).toBe("confirmed");

    await admin.mutation(api.manualPayments.confirm, { paymentId });
    const stay = await tourist.query(api.resorts.getStay, { resortBookingId: paidStay });
    expect(stay).toMatchObject({ depositPaid: true, payment: { method: "gcash", reference: "QR-GCASH-2222222222" } });
    const charge = await t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).find((c) => c.subject.id === paidStay));
    expect(charge).toMatchObject({ status: "held", charged: stay.stayQuote!.dueNow });
  });
});
