import { sentEmails } from "@convex-dev/auth/components/email/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { DAY_MS, localDate } from "./lib/time";

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

const day = (n: number) => localDate(Date.now() + n * DAY_MS);
const profileOf = (t: TestBackend, username: string) => t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!);
const noticesOf = async (t: TestBackend, username: string) => {
  const p = await profileOf(t, username);
  return await t.run((ctx) => ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).order("desc").collect());
};
const chargeOf = (t: TestBackend, id: string) => t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).find((c) => c.subject.id === id)!);

async function stayRequest(t: TestBackend, from = 5) {
  const tourist = await signInAs(t, "tourist");
  const owner = await signInAs(t, "resort");
  const p = await profileOf(t, "resort");
  const { resortId, roomId } = await t.run(async (ctx) => {
    const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
    return { resortId: resort._id, roomId: (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id };
  });
  const resortBookingId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: day(from), checkOut: day(from + 2) });
  return { tourist, owner, resortBookingId };
}

async function guideRequest(t: TestBackend) {
  const tourist = await signInAs(t, "tourist");
  const guide = await signInAs(t, "guide01");
  const p = await profileOf(t, "guide01");
  const g = await t.run(async (ctx) => (await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).unique())!);
  const date = day(6);
  const open = async () => (await guide.query(api.guides.dashboard, { onDate: day(0) }))!.calendar.find((c) => c.date === date)!.state;
  if (await open() === "off") await guide.mutation(api.guides.setDay, { date, available: true });
  const guideBookingId = await tourist.mutation(api.guides.request, { guideId: g._id, date, startTime: "09:00", groupSize: 2, request: { kind: "hourly", hours: 2, photoAddOn: false }, note: "" });
  return { tourist, guide, guideBookingId, open };
}

describe("a partner cancels after accepting", () => {
  it("stay: the guest gets the deposit and the fee back, reads why, and an open refund request is answered", async () => {
    const t = await seededBackend();
    const { tourist, owner, resortBookingId } = await stayRequest(t);
    const reason = "A pipe burst in the room.";
    await expect(owner.mutation(api.resorts.cancelByPlace, { resortBookingId, reason })).rejects.toThrow(/cannot_cancel/);
    await owner.mutation(api.resorts.respond, { resortBookingId, confirm: true });
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId, method: "gcash" });
    await tourist.mutation(api.stayRefunds.request, { resortBookingId, reason: "We may not be able to travel." });
    await expect(owner.mutation(api.resorts.cancelByPlace, { resortBookingId, reason: " " })).rejects.toThrow(/invalid_cancel_reason/);
    await expect(tourist.mutation(api.resorts.cancelByPlace, { resortBookingId, reason })).rejects.toThrow(/forbidden/);
    await owner.mutation(api.resorts.cancelByPlace, { resortBookingId, reason });
    const charge = await chargeOf(t, resortBookingId);
    expect(charge).toMatchObject({ status: "refunded", refunded: charge.charged });
    expect(await tourist.query(api.resorts.getStay, { resortBookingId })).toMatchObject({ status: "cancelled", closed: { by: "partner", reason }, refund: { status: "approved" } });
    expect((await noticesOf(t, "tourist"))[0]).toMatchObject({ title: "The place cancelled your stay", body: expect.stringContaining("to your GCash") });
    await expect(owner.mutation(api.resorts.cancelByPlace, { resortBookingId, reason })).rejects.toThrow(/cannot_cancel/);
  });

  it("stay: not while a driver pick-up is booked for the guest", async () => {
    const t = await seededBackend();
    const { owner, resortBookingId } = await stayRequest(t, 0);
    await owner.mutation(api.resorts.respond, { resortBookingId, confirm: true });
    await owner.mutation(api.resorts.requestPickup, { resortBookingId });
    await expect(owner.mutation(api.resorts.cancelByPlace, { resortBookingId, reason: "Closed for repairs" })).rejects.toThrow(/stay_has_pickup/);
  });

  it("guide: the tourist is told and the day closes", async () => {
    const t = await seededBackend();
    const { tourist, guide, guideBookingId, open } = await guideRequest(t);
    await expect(guide.mutation(api.guides.cancelByGuide, { guideBookingId, reason: "I am sick." })).rejects.toThrow(/cannot_cancel/);
    await guide.mutation(api.guides.respond, { guideBookingId, accept: true });
    expect((await guide.query(api.guides.dashboard, { onDate: day(0) }))!.upcoming.find((b) => b._id === guideBookingId)).toMatchObject({ canCancel: true });
    await guide.mutation(api.guides.cancelByGuide, { guideBookingId, reason: "I am sick." });
    const [mine] = (await tourist.query(api.guides.touristHistory, { status: "cancelled", paginationOpts: { numItems: 5, cursor: null } })).page;
    expect(mine).toMatchObject({ _id: guideBookingId, closed: { by: "partner", reason: "I am sick." } });
    expect(await open()).toBe("off");
    expect((await noticesOf(t, "tourist"))[0]!.title).toBe("Your guide cancelled");
  });

  it("restaurant: a confirmed order is refunded in full; a served one is not", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const tourist = await signInAs(t, "tourist");
    const p = await profileOf(t, "restaurant");
    const { restaurantId, menuItemId } = await t.run(async (ctx) => {
      const r = (await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", p._id)).first())!;
      return { restaurantId: r._id, menuItemId: (await ctx.db.query("menuItems").filter((q) => q.and(q.eq(q.field("restaurantId"), r._id), q.eq(q.field("available"), true))).first())!._id };
    });
    const newOrder = async () => {
      const orderId = await tourist.mutation(api.restaurantOrders.create, { restaurantId, date: day(2), time: "12:00", pax: 2, note: "", items: [{ menuItemId, qty: 1 }] });
      await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
      return { _id: orderId };
    };
    const order = await newOrder();
    await expect(owner.mutation(api.restaurantOrders.cancelByRestaurant, { orderId: order._id, reason: "Not yet accepted" })).rejects.toThrow(/cannot_cancel/);
    await owner.mutation(api.restaurantOrders.respond, { orderId: order._id, accept: true });
    await expect(tourist.mutation(api.restaurantOrders.cancelByRestaurant, { orderId: order._id, reason: "Not my place" })).rejects.toThrow(/forbidden/);
    await owner.mutation(api.restaurantOrders.cancelByRestaurant, { orderId: order._id, reason: "The gas ran out." });
    expect(await chargeOf(t, order._id)).toMatchObject({ status: "refunded" });
    expect(await t.run((ctx) => ctx.db.get("restaurantOrders", order._id))).toMatchObject({ status: "cancelled", cancelledBy: "restaurant", declineReason: "The gas ran out." });
    await expect(owner.mutation(api.restaurantOrders.cancelByRestaurant, { orderId: order._id, reason: "Again please" })).rejects.toThrow(/cannot_cancel/);
    const served = await newOrder();
    await t.run((ctx) => ctx.db.patch("restaurantOrders", served._id, { status: "served" }));
    await expect(owner.mutation(api.restaurantOrders.cancelByRestaurant, { orderId: served._id, reason: "Too late now" })).rejects.toThrow(/cannot_cancel/);
  });
});

describe("nobody answers a request", () => {
  it("closes after a day and tells both sides; an answered one is left alone", async () => {
    const t = await seededBackend();
    const stay = await stayRequest(t);
    const tour = await guideRequest(t);
    const asked = await stay.tourist.query(api.resorts.getStay, { resortBookingId: stay.resortBookingId });
    expect(Math.abs(asked.answerBy! - (Date.now() + DAY_MS))).toBeLessThan(60_000);
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.filter((j) => /closeUnanswered/.test(j.name))).toHaveLength(2);

    await tour.guide.mutation(api.guides.respond, { guideBookingId: tour.guideBookingId, accept: true });
    await t.mutation(internal.guides.closeUnanswered, { guideBookingId: tour.guideBookingId });
    expect(await t.run((ctx) => ctx.db.get("guideBookings", tour.guideBookingId))).toMatchObject({ status: "accepted" });

    await t.mutation(internal.resorts.closeUnanswered, { resortBookingId: stay.resortBookingId });
    expect(await stay.tourist.query(api.resorts.getStay, { resortBookingId: stay.resortBookingId })).toMatchObject({ status: "declined", closed: { by: "no_answer" }, answerBy: null });
    expect((await noticesOf(t, "tourist"))[0]!.title).toBe("The place did not answer");
    expect((await noticesOf(t, "resort"))[0]!.title).toBe("Booking request closed");
    await expect(stay.owner.mutation(api.resorts.respond, { resortBookingId: stay.resortBookingId, confirm: true })).rejects.toThrow(/already_answered/);
  });
});

describe("notices by email", () => {
  it("a username account adds an address with a code, then gets its notices there", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    expect(await admin.query(api.email.mine, {})).toEqual({ available: true, address: null, added: false, waitingFor: null });
    await expect(admin.mutation(api.email.add, { email: "not an email" })).rejects.toThrow(/invalid_alert_email/);
    await admin.mutation(api.email.add, { email: " Boss@Kadao-Staff.ph " });
    const code = (await sentEmails(t)).at(-1)!.text!.match(/\d{6}/)![0];
    expect(await admin.mutation(api.email.confirm, { code: code === "000000" ? "000001" : "000000" })).toBe(false);
    expect(await admin.query(api.email.mine, {})).toMatchObject({ address: null, waitingFor: "boss@kadao-staff.ph" });
    expect(await admin.mutation(api.email.confirm, { code })).toBe(true);

    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.me.updateDetails, { name: "<b>Marc</b>", phone: "0917 555 0101", birthday: null, address: null, emergencyContact: null });
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });
    const [sos] = await noticesOf(t, "admin");
    await t.mutation(internal.email.send, { notificationId: sos!._id });
    const mail = (await sentEmails(t)).at(-1)!;
    expect(mail).toMatchObject({ to: ["boss@kadao-staff.ph"], subject: "SOS: call now" });
    expect(mail.text).toContain("https://kadao.test/admin/updates");
    expect(mail.html).not.toContain("<b>Marc");

    await admin.mutation(api.email.remove, {});
    const before = (await sentEmails(t)).length;
    await t.mutation(internal.email.send, { notificationId: sos!._id });
    expect(await sentEmails(t)).toHaveLength(before);
  });

  it("limits wrong codes, old codes and how many codes one account sends", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    await owner.mutation(api.email.add, { email: "a@kainan.ph" });
    const code = (await sentEmails(t)).at(-1)!.text!.match(/\d{6}/)![0];
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) expect(await owner.mutation(api.email.confirm, { code: wrong })).toBe(false);
    await expect(owner.mutation(api.email.confirm, { code })).rejects.toThrow(/alert_code_expired/);
    await owner.mutation(api.email.remove, {});
    for (let i = 0; i < 4; i++) await owner.mutation(api.email.add, { email: `b${i}@kainan.ph` });
    await expect(owner.mutation(api.email.add, { email: "c@kainan.ph" })).rejects.toThrow(/alert_email_wait/);
    const late = (await sentEmails(t)).at(-1)!.text!.match(/\d{6}/)![0];
    vi.useFakeTimers({ now: Date.now() + 16 * 60_000, toFake: ["Date"] });
    await expect(owner.mutation(api.email.confirm, { code: late })).rejects.toThrow(/alert_code_expired/);
  });

  it("goes to people without the app, never for chat, and never to test addresses", async () => {
    const t = await seededBackend();
    const { resortBookingId, owner } = await stayRequest(t);
    const queued = async () => (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((j) => /email/.test(j.name)).length;
    const start = await queued();
    await owner.mutation(api.resorts.respond, { resortBookingId, confirm: true });
    expect(await queued()).toBe(start + 1);
    await owner.mutation(api.chat.send, { thread: { kind: "stay", id: resortBookingId }, body: "See you soon" });
    expect(await queued()).toBe(start + 1);

    const guest = await signUpTourist(t, "someone@example.com");
    const p = await profileOf(t, "someone@example.com");
    const notificationId = await t.run((ctx) => ctx.db.insert("notifications", { tenantId: p.tenantId, profileId: p._id, type: "system", title: "Hi", body: "Hello", bookingId: null, read: false }));
    const sent = (await sentEmails(t)).length;
    await t.mutation(internal.email.send, { notificationId });
    expect(await sentEmails(t)).toHaveLength(sent);
    expect(await guest.query(api.email.mine, {})).toMatchObject({ address: "someone@example.com", added: false });
  });
});

describe("an admin helps someone who forgot their password", () => {
  it("gives a new one once, signs them out everywhere, and logs it without the password", async () => {
    const t = await seededBackend();
    const driver = await signInAs(t, "driver01");
    const admin = await signInAs(t, "admin");
    const { _id: profileId } = await profileOf(t, "driver01");
    expect(await admin.query(api.adminUsers.detail, { profileId })).toMatchObject({ passwordResettable: true });
    const password = await admin.mutation(api.adminUsers.resetPassword, { profileId });
    expect(password).toMatch(/^Kadao(-[a-z2-9]{4}){3}$/);
    expect(await t.mutation(api.auth.signInWithUsernamePassword, { username: "driver01", password: "Bolinao-Demo-2026" })).toMatchObject({ status: "error" });
    expect(await t.mutation(api.auth.signInWithUsernamePassword, { username: "driver01", password })).toMatchObject({ status: "complete" });
    // The session from before the reset is over.
    await expect(driver.query(api.dispatch.driverHome, { onDate: day(0) })).rejects.toThrow(/profile_missing|not_signed_in/);
    const log = await t.run((ctx) => ctx.db.query("auditLog").order("desc").first());
    expect(log).toMatchObject({ action: "user.reset_password", entityId: profileId });
    expect(JSON.stringify([log, await noticesOf(t, "driver01")])).not.toContain(password);
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.adminUsers.resetPassword, { profileId })).rejects.toThrow(/forbidden/);
  });

  it("not for super admins, themselves, or people who sign in with an email", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    await signInAs(t, "superadmin");
    for (const who of ["superadmin", "admin"]) await expect(admin.mutation(api.adminUsers.resetPassword, { profileId: (await profileOf(t, who))._id })).rejects.toThrow(/forbidden/);
    await signUpTourist(t, "ana@kadao-guest.ph");
    await expect(admin.mutation(api.adminUsers.resetPassword, { profileId: (await profileOf(t, "ana@kadao-guest.ph"))._id })).rejects.toThrow(/password_not_resettable/);
  });
});

describe("the town's emergency numbers", () => {
  it("an admin saves them, everyone sees them after 911, and bad ones are refused", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const tourist = await signInAs(t, "tourist");
    const numbers = [{ label: "Bolinao  Rescue", number: "(075) 555 0100", verified: true }];
    await expect(tourist.mutation(api.admin.setEmergencyNumbers, { numbers })).rejects.toThrow(/forbidden/);
    for (const bad of [[{ label: "X", number: "911", verified: true }], [{ label: "Police", number: "call us", verified: true }], [...numbers, { ...numbers[0]!, label: "bolinao rescue" }]]) {
      await expect(admin.mutation(api.admin.setEmergencyNumbers, { numbers: bad })).rejects.toThrow(/invalid_emergency_numbers/);
    }
    await admin.mutation(api.admin.setEmergencyNumbers, { numbers });
    expect(await t.query(api.catalog.emergencyNumbers, { tenantSlug: "bolinao" })).toEqual([
      { label: "National emergency", number: "911", verified: true }, { label: "Bolinao Rescue", number: "(075) 555 0100", verified: true },
    ]);
  });
});
