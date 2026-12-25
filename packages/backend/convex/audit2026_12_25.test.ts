import { DEFAULT_RATE_CARD } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DAY_MS, localDate } from "./lib/time";

/** Regressions from the audit of 2026-12-25 (docs/test-reports/2026-12-25-audit.md). */

const MIN = 60_000;
const HOUR = 60 * MIN;
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).buffer;
type Client = Awaited<ReturnType<typeof signInAs>>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const at = (now: number) => vi.useFakeTimers({ now, toFake: ["Date"] });
const day = (n: number) => localDate(Date.now() + n * DAY_MS);
const profileOf = (t: TestBackend, username: string) => t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!);
const titlesOf = async (t: TestBackend, username: string) => {
  const p = await profileOf(t, username);
  return await t.run(async (ctx) => (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).collect()).map((n) => n.title));
};
const bookingOf = (t: TestBackend, id: Id<"bookings">) => t.run(async (ctx) => (await ctx.db.get("bookings", id))!);
const chargeOf = (t: TestBackend, id: string) => t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).find((c) => c.subject.id === id)!);

/** Production: no demo charges, Kadao's GCash QR set up. Everyone needed signs in first. */
async function qrTown(...extra: string[]) {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");
  await superAdmin.mutation(api.rideRates.publish, { card: DEFAULT_RATE_CARD, expectedVersion: 0 });
  const qrId = await superAdmin.action(api.media.upload, { purpose: "payment_qr", mime: "image/png", bytes: PNG });
  await superAdmin.mutation(api.manualPayments.setAccount, { method: "gcash", qrId, accountName: "Kadao Travel", accountNumber: "0917 123 4567" });
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const others: Record<string, Client> = {};
  for (const name of extra) others[name] = await signInAs(t, name);
  vi.stubEnv("DEMO_MODE", undefined);
  return { t, tourist, admin, others };
}

async function bookCharter(c: Client, pickupAt: number) {
  const input = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
  const q = await c.query(api.rideRates.quote, { tenantSlug: "bolinao", ...input });
  if (!q || "unavailable" in q) throw new Error("no quote");
  return await c.mutation(api.bookings.createCharter, { ...input, pickupAt, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
}

/** A charter paid (demo) and accepted by driver01, the only approved driver. */
async function acceptedCharter(pickupIn: number) {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  const p = await profileOf(t, "driver01");
  const driverId = await t.run(async (ctx) => {
    let mine: Id<"drivers"> | null = null;
    for (const d of await ctx.db.query("drivers").collect()) {
      if (d.profileId === p._id) {
        mine = d._id;
        await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "tricycle" });
      } else if (d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
    }
    return mine!;
  });
  const pickupAt = Date.now() + pickupIn;
  const bookingId = await bookCharter(tourist, pickupAt);
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  const offer = (await driver.query(api.dispatch.driverHome, { onDate: day(0) })).offer!;
  await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
  expect(await bookingOf(t, bookingId)).toMatchObject({ status: "accepted", driverId });
  return { t, tourist, driver, driverId, bookingId, pickupAt };
}

async function resortOf(t: TestBackend) {
  const p = await profileOf(t, "resort");
  return await t.run(async (ctx) => {
    const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
    return { resortId: resort._id, roomId: (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id };
  });
}

async function confirmedStay(t: TestBackend, from: number, nights = 2) {
  const tourist = await signInAs(t, "tourist");
  const owner = await signInAs(t, "resort");
  const stayId = await tourist.mutation(api.resorts.request, { ...(await resortOf(t)), checkIn: day(from), checkOut: day(from + nights) });
  await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
  return { tourist, owner, stayId };
}

/** An accepted invitation that gave this account its role. */
const grantOf = (t: TestBackend, username: string, role: "driver" | "guide" | "resort") => t.run(async (ctx) => {
  const target = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!;
  const actor = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "superadmin")).unique())!;
  return await ctx.db.insert("accountInvites", { tenantId: target.tenantId, actorId: actor._id, role, status: "accepted", expiresAt: Date.now(), grantedRole: true, acceptedBy: target._id });
});

describe("Remove access (an invited role) follows the same rules as Set roles", () => {
  it("a guide with an accepted tour keeps the role", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const tourist = await signInAs(t, "tourist");
    const guide = await signInAs(t, "guide01");
    const p = await profileOf(t, "guide01");
    const g = await t.run(async (ctx) => (await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).unique())!);
    const date = day(6);
    if ((await guide.query(api.guides.dashboard, { onDate: day(0) }))!.calendar.find((c) => c.date === date)!.state === "off") await guide.mutation(api.guides.setDay, { date, available: true });
    const guideBookingId = await tourist.mutation(api.guides.request, { guideId: g._id, date, startTime: "09:00", groupSize: 2, request: { kind: "hourly", hours: 2, photoAddOn: false }, note: "" });
    await guide.mutation(api.guides.respond, { guideBookingId, accept: true });
    await expect(root.mutation(api.adminUsers.removeInvitedRole, { inviteId: await grantOf(t, "guide01", "guide") })).rejects.toThrow(/role_has_tours/);
    expect((await profileOf(t, "guide01")).roles).toContain("guide");
  });

  it("an owner with a listing keeps the role", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    await expect(root.mutation(api.adminUsers.removeInvitedRole, { inviteId: await grantOf(t, "resort", "resort") })).rejects.toThrow(/role_has_listing/);
  });

  it("a driver who is using the app as a tourist gives their booked rides back", async () => {
    const { t, driver, bookingId } = await acceptedCharter(30 * HOUR);
    const root = await signInAs(t, "superadmin");
    const p = await profileOf(t, "driver01");
    await t.run((ctx) => ctx.db.patch("profiles", p._id, { roles: ["tourist", "driver"] }));
    await driver.mutation(api.me.switchRole, { role: "tourist" });
    expect(await bookingOf(t, bookingId)).toMatchObject({ status: "accepted" });
    await root.mutation(api.adminUsers.removeInvitedRole, { inviteId: await grantOf(t, "driver01", "driver") });
    expect((await bookingOf(t, bookingId)).driverId).toBeNull();
  });
});

describe("a stay confirmed on the day of arrival", () => {
  it("is not cancelled under a guest who is already there, only because the deposit was not paid online", async () => {
    const t = await seededBackend();
    // Noon in Manila, so the time to pay runs out on the next day.
    at(Date.parse(`${day(1)}T12:00:00+08:00`));
    const { stayId } = await confirmedStay(t, 0);
    at(Date.now() + 25 * HOUR);
    await t.mutation(internal.resorts.expireUnpaidStay, { resortBookingId: stayId });
    expect((await t.run((ctx) => ctx.db.get("resortBookings", stayId)))!.status).toBe("confirmed");
  });

  it("the place can complete it without a QR (the guest has none), and Kadao holds nothing", async () => {
    const t = await seededBackend();
    at(Date.parse(`${day(1)}T12:00:00+08:00`));
    const { owner, stayId } = await confirmedStay(t, 0, 1);
    at(Date.now() + 25 * HOUR);
    await owner.mutation(api.resorts.completeStay, { resortBookingId: stayId });
    expect((await t.run((ctx) => ctx.db.get("resortBookings", stayId)))!.completedAt).toBeDefined();
  });

  it("the place can free the dates when the guest never paid and never came, without a strike", async () => {
    const t = await seededBackend();
    at(Date.parse(`${day(1)}T12:00:00+08:00`));
    const { owner, stayId } = await confirmedStay(t, 0, 3);
    at(Date.now() + 25 * HOUR);
    await owner.mutation(api.resorts.cancelByPlace, { resortBookingId: stayId, reason: "The guest did not come." });
    expect((await t.run((ctx) => ctx.db.get("resortBookings", stayId)))!.status).toBe("cancelled");
    expect(await t.run((ctx) => ctx.db.query("partnerStrikes").collect())).toEqual([]);
    expect(await titlesOf(t, "tourist")).toContain("Stay closed: deposit not paid");
  });

  it("a paid stay cannot be cancelled by the place after the check-in day, and still needs the scan", async () => {
    const t = await seededBackend();
    at(Date.parse(`${day(1)}T12:00:00+08:00`));
    const { tourist, owner, stayId } = await confirmedStay(t, 0, 1);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    at(Date.now() + 25 * HOUR);
    await expect(owner.mutation(api.resorts.cancelByPlace, { resortBookingId: stayId, reason: "The guest did not come." })).rejects.toThrow(/cannot_cancel/);
    await expect(owner.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow(/check_in_scan_required/);
  });

  it("an unpaid stay that has not started is still freed", async () => {
    const t = await seededBackend();
    const { stayId } = await confirmedStay(t, 5);
    at(Date.now() + 25 * HOUR);
    await t.mutation(internal.resorts.expireUnpaidStay, { resortBookingId: stayId });
    expect((await t.run((ctx) => ctx.db.get("resortBookings", stayId)))!.status).toBe("cancelled");
  });
});

describe("a refunded stay with a guest pick-up", () => {
  it("the pick-up is cancelled too, so no driver goes and the place is not charged", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const { tourist, owner, stayId } = await confirmedStay(t, 0);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const pickupId = await owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId });
    await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "We may not be able to travel." });
    const { _id: requestId } = (await admin.query(api.stayRefunds.queue, { status: "requested" })).find((r) => r.reason.startsWith("We may not"))!;
    await admin.mutation(api.stayRefunds.approve, { requestId, note: "The place agreed." });
    expect((await bookingOf(t, pickupId)).status).toBe("cancelled");
  });
});

describe("cancelling a ride whose driver is late", () => {
  it("costs nothing, also with the ordinary Cancel", async () => {
    const { t, tourist, bookingId, pickupAt } = await acceptedCharter(3 * HOUR);
    at(pickupAt + 2 * HOUR);
    await tourist.mutation(api.bookings.cancel, { bookingId });
    const booking = await bookingOf(t, bookingId);
    expect(booking.status).toBe("cancelled");
    expect(booking.lateCancel).toBeUndefined();
  });

  it("the same Cancel still costs the late fee while the driver is on time", async () => {
    const { t, tourist, bookingId } = await acceptedCharter(3 * HOUR);
    await tourist.mutation(api.bookings.cancel, { bookingId });
    expect((await bookingOf(t, bookingId)).lateCancel?.driverFee).toBeGreaterThan(0);
  });
});

describe("map pins", () => {
  it("a stay's pin must be in the area rides serve, as for restaurants", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "resort");
    const root = await signInAs(t, "superadmin");
    // A comma in the wrong place: Africa, not Bolinao.
    await expect(owner.mutation(api.resorts.setLocation, { location: { lat: 16.39, lng: 11.989 } })).rejects.toThrow(/invalid_resort_location/);
    await expect(root.mutation(api.listingAdmin.save, { kind: "resort", details: { name: "Far Away Inn", description: "", location: { lat: 16.39, lng: 11.989 } } })).rejects.toThrow(/invalid_value/);
    await owner.mutation(api.resorts.setLocation, { location: { lat: 16.39, lng: 119.89 } });
  });
});

describe("a payment Kadao confirms late", () => {
  it("a pre-order confirmed after its time is refunded without a strike for the restaurant, which never saw it", async () => {
    const { t, tourist, admin } = await qrTown("restaurant");
    const owner = await profileOf(t, "restaurant");
    const { restaurantId, menuItemId } = await t.run(async (ctx) => {
      const r = (await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", owner._id)).first())!;
      return { restaurantId: r._id, menuItemId: (await ctx.db.query("menuItems").filter((q) => q.and(q.eq(q.field("restaurantId"), r._id), q.eq(q.field("available"), true))).first())!._id };
    });
    const orderId = await tourist.mutation(api.restaurantOrders.create, { restaurantId, date: day(1), time: "12:00", pax: 2, note: "", items: [{ menuItemId, qty: 1 }] });
    await tourist.mutation(api.manualPayments.submit, { subject: { kind: "restaurantOrder", id: orderId }, method: "gcash", reference: "7770001111" });
    at(Date.parse(`${day(1)}T14:00:00+08:00`));
    const paymentId = await t.run(async (ctx) => (await ctx.db.query("manualPayments").collect()).find((p) => p.subject.id === orderId)!._id);
    await admin.mutation(api.manualPayments.confirm, { paymentId });
    await t.mutation(internal.restaurantOrders.expireUnanswered, { orderId });
    expect(await chargeOf(t, orderId)).toMatchObject({ status: "refunded" });
    const strikes = await t.run(async (ctx) => (await ctx.db.query("partnerStrikes").collect()).filter((s) => s.booking === `restaurantOrders:${orderId}`));
    expect(strikes).toEqual([]);
    expect(await titlesOf(t, "restaurant")).not.toContain("New pre-order");
  });

  it("an event deposit confirmed after the place closed the event is released, not held for good", async () => {
    const { t, tourist, admin, others } = await qrTown("venue");
    const venue = others.venue!;
    const restaurantId = await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Bolinao Bay Pavilion")).first())!._id);
    const eventId = await tourist.mutation(api.restaurantEvents.request, { restaurantId, date: day(5), time: "17:00", guests: 60, occasion: "Debut party", message: "" });
    await venue.mutation(api.restaurantEvents.answer, { eventId, accept: true, reply: "Available that day.", deposit: 500_000 });
    await tourist.mutation(api.manualPayments.submit, { subject: { kind: "event", id: eventId }, method: "gcash", reference: "7770002222" });
    at(Date.now() + 6 * DAY_MS);
    await venue.mutation(api.restaurantEvents.complete, { eventId });
    const paymentId = await t.run(async (ctx) => (await ctx.db.query("manualPayments").collect()).find((p) => p.subject.id === eventId)!._id);
    await admin.mutation(api.manualPayments.confirm, { paymentId });
    at(Date.now() + 10 * DAY_MS);
    await t.mutation(internal.restaurantEvents.settleDeposit, { eventId });
    expect(await chargeOf(t, eventId)).toMatchObject({ status: "released" });
  });
});

describe("payouts", () => {
  it("a place owed money is on the list however many free listings the town has", async () => {
    const { t, admin } = await qrTown();
    const resortId = await t.run(async (ctx) => {
      const tenantId = (await ctx.db.query("tenants").first())!._id;
      const profileId = (await ctx.db.query("profiles").first())!._id;
      for (let i = 0; i < 205; i++) await ctx.db.insert("resorts", { tenantId, ownerId: null, name: `Free stay ${i}`, description: "", rating: 0, ratingCount: 0, permit: null });
      const id = await ctx.db.insert("resorts", { tenantId, ownerId: profileId, name: "Owed Beach House", description: "", rating: 0, ratingCount: 0, permit: null });
      const charge = await ctx.db.query("gatewayCharges").first();
      const { _id, _creationTime, ...rest } = charge!;
      void _id; void _creationTime;
      await ctx.db.insert("gatewayCharges", { ...rest, business: { kind: "resort", id }, businessShare: 100_000, status: "released", payoutId: undefined });
      return id;
    });
    expect((await admin.query(api.payouts.overview, {})).map((r) => r._id)).toContain(resortId);
  });
});

describe("ride places", () => {
  it("a stay added after the first 200 can be chosen for a ride", async () => {
    const t = await seededBackend();
    const id = await t.run(async (ctx) => {
      const tenantId = (await ctx.db.query("tenants").first())!._id;
      for (let i = 0; i < 205; i++) await ctx.db.insert("resorts", { tenantId, ownerId: null, name: `Free stay ${i}`, description: "", rating: 0, ratingCount: 0, permit: null });
      return await ctx.db.insert("resorts", { tenantId, ownerId: null, name: "Newest stay", description: "", rating: 0, ratingCount: 0, permit: null });
    });
    expect((await t.query(api.catalog.ridePlacesForTenant, { tenantSlug: "bolinao" })).map((p) => p.id)).toContain(`resort:${id}`);
  });
});

describe("reports about one ride", () => {
  it("a second report of another kind is taken; the same kind twice is not", async () => {
    const { t, tourist, bookingId } = await acceptedCharter(3 * HOUR);
    const report = (category: "lost_item" | "harassment") => tourist.mutation(api.safety.createReport, { bookingId, category, text: "", photoId: null });
    await report("lost_item");
    await report("harassment");
    await expect(report("lost_item")).rejects.toThrow(/already_reported/);
    expect(await t.run((ctx) => ctx.db.query("reports").withIndex("by_bookingId_and_reporterId", (q) => q.eq("bookingId", bookingId)).collect())).toHaveLength(2);
    const shown = await tourist.query(api.bookings.get, { bookingId });
    expect(shown.canReport).toBe(true);
    expect(shown.myReports.map((r) => r.category)).toEqual(["harassment", "lost_item"]);
    expect(shown.myReport?.category).toBe("harassment");
  });
});

describe("SOS", () => {
  it("still reaches the admins from an account that was suspended during a ride", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const p = await profileOf(t, "tourist");
    await t.run((ctx) => ctx.db.patch("profiles", p._id, { suspended: true }));
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: 16.39, lng: 119.89 });
    expect(await titlesOf(t, "admin")).toContain("SOS: call now");
  });
});
