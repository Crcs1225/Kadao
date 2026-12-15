import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

/** Booking chat (decided 2026-12-09): the two sides of one booking, open while it is on, 90-day retention. */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Backend = Awaited<ReturnType<typeof seededBackend>>;
type Client = Awaited<ReturnType<typeof signInAs>>;

afterEach(() => vi.useRealTimers());

const today = () => new Date(Date.now() + 8 * HOUR).toISOString().slice(0, 10);

async function soleDriver(t: Backend, username: string) {
  await t.run(async (ctx) => {
    const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique();
    for (const d of await ctx.db.query("drivers").collect()) {
      if (d.profileId === profile!._id) await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "tricycle" });
      else if (d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
    }
  });
  return await signInAs(t, username);
}

/** A paid one-way ride, accepted by the only approved driver. */
async function acceptedRide(t: Backend, tourist: Client, driver: Client) {
  const input = { tenantSlug: "bolinao", vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
  const q = await tourist.query(api.rideRates.quote, input);
  if (!q || "unavailable" in q) throw new Error("no quote");
  const { tenantSlug: _, ...rest } = input;
  const bookingId = await tourist.mutation(api.bookings.createCharter, {
    ...rest, pickupAt: Date.now() + 3 * HOUR,
    expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total },
  });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  const thread = { kind: "ride" as const, id: bookingId };
  // Before a driver accepts, there is nobody to talk to.
  expect((await tourist.query(api.chat.thread, { thread, now: Date.now() }))!.open).toBe(false);
  const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
  await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
  return { bookingId, thread };
}

describe("booking chat", () => {
  it("starts empty for a replacement driver, who is alerted, while staff still see who wrote what", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await soleDriver(t, "driver01");
    await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver02")).unique();
      const d = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", p!._id)).unique();
      await ctx.db.patch("drivers", d!._id, { status: "approved", vehicle: "tricycle" });
    });
    const drivers = [await signInAs(t, "driver01"), await signInAs(t, "driver02")];
    const accept = async () => {
      for (const d of drivers) {
        const offer = (await d.query(api.dispatch.driverHome, { onDate: today() })).offer;
        if (!offer) continue;
        await d.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
        return d;
      }
      throw new Error("no offer");
    };
    const input = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
    const q = await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...input });
    if (!q || "unavailable" in q) throw new Error("no quote");
    const bookingId = await tourist.mutation(api.bookings.createCharter, {
      ...input, pickupAt: Date.now() + 3 * DAY, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total },
    });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const thread = { kind: "ride" as const, id: bookingId };
    const read = async (who: Client) => (await who.query(api.chat.thread, { thread, now: Date.now() }))?.messages.map((m) => [m.mine, m.body]);

    const first = await accept();
    await first.mutation(api.chat.send, { thread, body: "Pay me extra" });
    await tourist.mutation(api.chat.send, { thread, body: "My gate code is 4321" });
    await tourist.mutation(api.bookings.askOtherDriver, { bookingId });
    await new Promise((done) => setTimeout(done, 5));
    const second = await accept();
    expect(second).not.toBe(first);

    expect(await read(second)).toEqual([]);
    expect(await second.query(api.chat.unread, { thread })).toBe(0);
    expect(await read(tourist)).toEqual([]);
    expect(await read(first)).toBeUndefined();
    // The tourist wrote to the first driver moments ago: the new driver is still alerted.
    const alerts = () => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.chat?.id === bookingId).length);
    const before = await alerts();
    await tourist.mutation(api.chat.send, { thread, body: "Hello, new driver" });
    expect(await alerts()).toBe(before + 1);
    expect(await read(second)).toEqual([[false, "Hello, new driver"]]);

    await second.mutation(api.chat.report, { thread, reason: "Please check this chat" });
    const admin = await signInAs(t, "admin");
    const { page } = await admin.query(api.chat.reportsPage, { status: "open", paginationOpts: { numItems: 5, cursor: null } });
    const opened = await admin.mutation(api.chat.readReported, { reportId: page[0]!._id });
    expect(opened.messages).toHaveLength(3);
    expect(opened.messages[0]!.from).toMatch(/\(earlier driver\)$/);
  });

  it("stops messages both ways after a block, says nothing about who blocked, and can be undone", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const { thread } = await acceptedRide(t, tourist, driver);
    await driver.mutation(api.chat.send, { thread, body: "Hello" });

    await tourist.mutation(api.chat.setBlocked, { thread, blocked: true });
    await tourist.mutation(api.chat.setBlocked, { thread, blocked: true });
    expect(await tourist.query(api.chat.thread, { thread, now: Date.now() })).toMatchObject({ open: false, blockedByMe: true });
    expect(await driver.query(api.chat.thread, { thread, now: Date.now() })).toMatchObject({ open: false, blockedByMe: false, closedReason: "You cannot send messages in this chat." });
    await expect(driver.mutation(api.chat.send, { thread, body: "Why?" })).rejects.toThrow(/chat_blocked/);
    await expect(tourist.mutation(api.chat.send, { thread, body: "Hi" })).rejects.toThrow(/chat_blocked/);
    // The blocked side cannot lift it.
    await driver.mutation(api.chat.setBlocked, { thread, blocked: false });
    await expect(driver.mutation(api.chat.send, { thread, body: "Why?" })).rejects.toThrow(/chat_blocked/);
    // A stranger cannot block anyone through someone else's booking.
    const stranger = await signInAs(t, "driver02");
    await expect(stranger.mutation(api.chat.setBlocked, { thread, blocked: true })).rejects.toThrow(/chat_not_found/);

    await tourist.mutation(api.chat.setBlocked, { thread, blocked: false });
    await driver.mutation(api.chat.send, { thread, body: "On my way" });
    expect(await tourist.query(api.chat.thread, { thread, now: Date.now() })).toMatchObject({ open: true, blockedByMe: false });
  });

  it("lets the tourist and the driver of a ride talk, alerts the other side once per burst, and keeps others out", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const { thread } = await acceptedRide(t, tourist, driver);

    await tourist.mutation(api.chat.send, { thread, body: "  I'm at the gate with a blue bag  " });
    await tourist.mutation(api.chat.send, { thread, body: "Next to the store" });
    const seen = (await driver.query(api.chat.thread, { thread, now: Date.now() }))!;
    expect(seen).toMatchObject({ open: true, withRole: "tourist" });
    expect(seen.messages.map((m) => [m.mine, m.body])).toEqual([[false, "I'm at the gate with a blue bag"], [false, "Next to the store"]]);
    expect(await driver.query(api.chat.unread, { thread })).toBe(2);
    // One alert for the burst, not one per message.
    const alerts = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.chat?.id === thread.id));
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.title).toMatch(/^Message from /);

    await driver.mutation(api.chat.markThreadRead, { thread });
    expect(await driver.query(api.chat.unread, { thread })).toBe(0);
    await driver.mutation(api.chat.send, { thread, body: "Coming, 5 minutes" });
    expect((await tourist.query(api.chat.thread, { thread, now: Date.now() }))!.messages.at(-1)).toMatchObject({ mine: false, body: "Coming, 5 minutes" });

    // Someone else's booking stays private.
    const other = await signInAs(t, "driver02");
    expect(await other.query(api.chat.thread, { thread, now: Date.now() })).toBeNull();
    await expect(other.mutation(api.chat.send, { thread, body: "hi" })).rejects.toThrow(/chat_not_found/);
    // Empty or too long messages are refused.
    await expect(tourist.mutation(api.chat.send, { thread, body: "   " })).rejects.toThrow(/invalid_chat_message/);
    await expect(tourist.mutation(api.chat.send, { thread, body: "x".repeat(1001) })).rejects.toThrow(/invalid_chat_message/);
  });

  it("closes when the ride is cancelled but can still be read", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const { bookingId, thread } = await acceptedRide(t, tourist, driver);
    await tourist.mutation(api.chat.send, { thread, body: "See you" });
    await t.run((ctx) => ctx.db.patch("bookings", bookingId as Id<"bookings">, { status: "cancelled" }));
    const view = (await tourist.query(api.chat.thread, { thread, now: Date.now() }))!;
    expect(view.open).toBe(false);
    expect(view.messages).toHaveLength(1);
    await expect(tourist.mutation(api.chat.send, { thread, body: "Hello?" })).rejects.toThrow(/chat_closed/);
  });

  it("connects a tourist with the resort owner for a stay request, and with the restaurant owner for an order", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const resort = await signInAs(t, "resort");
    const restaurant = await signInAs(t, "restaurant");
    const { stayId, orderId } = await t.run(async (ctx) => {
      const profile = (u: string) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", u)).unique();
      const me = (await profile("tourist"))!;
      const resortOwner = (await profile("resort"))!;
      const place = (await ctx.db.query("resorts").collect()).find((r) => r.ownerId === resortOwner._id)!;
      const day = (n: number) => new Date(Date.now() + 8 * HOUR + n * DAY).toISOString().slice(0, 10);
      const stayId = await ctx.db.insert("resortBookings", {
        tenantId: me.tenantId, resortId: place._id, roomId: null, touristId: me._id, checkIn: day(3), checkOut: day(5),
        status: "requested", pickupBookingId: null,
      });
      const restaurantOwner = (await profile("restaurant"))!;
      const shop = (await ctx.db.query("restaurants").collect()).find((r) => r.ownerId === restaurantOwner._id)!;
      const orderId = await ctx.db.insert("restaurantOrders", {
        tenantId: me.tenantId, restaurantId: shop._id, touristId: me._id, date: day(1), time: "18:00", pax: 2, note: "",
        items: [], quote: { itemsTotal: 0, bookingFee: 0, total: 0 }, status: "requested", code: "TEST01",
      } as never);
      return { stayId, orderId };
    });

    const stay = { kind: "stay" as const, id: stayId };
    await tourist.mutation(api.chat.send, { thread: stay, body: "Can we check in early?" });
    const resortView = (await resort.query(api.chat.thread, { thread: stay, now: Date.now() }))!;
    expect(resortView.messages[0]).toMatchObject({ mine: false, body: "Can we check in early?" });
    await resort.mutation(api.chat.send, { thread: stay, body: "Yes, from 11 AM" });

    const order = { kind: "order" as const, id: orderId };
    await tourist.mutation(api.chat.send, { thread: order, body: "No onions please" });
    expect((await restaurant.query(api.chat.thread, { thread: order, now: Date.now() }))!.withName).toBeTruthy();
    // The resort owner is not part of the restaurant order.
    expect(await resort.query(api.chat.thread, { thread: order, now: Date.now() })).toBeNull();
    // An unpaid order never reached the restaurant, so its chat is closed.
    await t.run((ctx) => ctx.db.patch("restaurantOrders", orderId, { status: "pending_payment" }));
    expect((await tourist.query(api.chat.thread, { thread: order, now: Date.now() }))!.open).toBe(false);
    await expect(tourist.mutation(api.chat.send, { thread: order, body: "Hello?" })).rejects.toThrow(/chat_closed/);
  });

  it("lets staff read a chat only once it is reported, and logs each look", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const { thread } = await acceptedRide(t, tourist, driver);
    await driver.mutation(api.chat.send, { thread, body: "Pay me cash instead, cheaper" });
    await tourist.mutation(api.chat.report, { thread, reason: "Asked me to pay outside Kadao" });
    await expect(tourist.mutation(api.chat.report, { thread, reason: "Again please" })).rejects.toThrow(/chat_already_reported/);

    const admin = await signInAs(t, "admin");
    const page = await admin.query(api.chat.reportsPage, { status: "open", paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page).toHaveLength(1);
    const opened = await admin.mutation(api.chat.readReported, { reportId: page.page[0]!._id });
    expect(opened.messages[0]).toMatchObject({ body: "Pay me cash instead, cheaper" });
    expect(opened.messages[0]!.from).toMatch(/\(driver\)$/);
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log.some((row) => row.action === "chat.read_reported")).toBe(true);
    await admin.mutation(api.chat.closeReport, { reportId: page.page[0]!._id, resolution: "Warned the driver" });
    // A tourist cannot open the staff view.
    await expect(tourist.query(api.chat.reportsPage, { status: "open", paginationOpts: { numItems: 10, cursor: null } })).rejects.toThrow(/forbidden/);
  });

  it("deletes messages older than 90 days", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const { thread } = await acceptedRide(t, tourist, driver);
    await tourist.mutation(api.chat.send, { thread, body: "Old message" });
    vi.useFakeTimers({ now: Date.now() + 91 * DAY, toFake: ["Date"] });
    await t.mutation(internal.chat.purgeOldMessages, {});
    expect(await t.run((ctx) => ctx.db.query("chatMessages").collect())).toHaveLength(0);
  });
});
