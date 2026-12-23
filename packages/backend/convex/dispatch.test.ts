import { pesos } from "@kadao/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend, rideSecret } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const TERMINAL = "BLN-T1";
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
type Client = Awaited<ReturnType<typeof signInAs>>;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup(drivers: string[]) {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const d: Record<string, Client> = {};
  for (const name of drivers) {
    d[name] = await signInAs(t, name);
    await d[name].mutation(api.dispatch.goOnline, {});
  }
  return { t, tourist, d };
}

async function bookAndPay(tourist: Client, destinationSlug = "patar") {
  const id = await tourist.mutation(internal.bookings.createRide, { destinationSlug, pickup: "Poblacion TODA Terminal", pickupAt: null });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" });
  return id;
}

const home = (c: Client) => c.query(api.dispatch.driverHome, { onDate: today() });

/** Move past the 30 s accept window and run the expiry job. */
async function expireWindow(t: TestBackend) {
  vi.advanceTimersByTime(31_000);
  await t.finishInProgressScheduledFunctions();
}

async function rideLine(t: TestBackend) {
  const q = await t.run((ctx) => ctx.db.query("queues").filter((x) => x.eq(x.field("rotation"), "ride")).unique());
  const names = await t.run(async (ctx) =>
    Promise.all(q!.line.map(async (id) => (await ctx.db.get("profiles", (await ctx.db.get("drivers", id))!.profileId))!.username)),
  );
  return names;
}

describe("D-04 rotation queue and offers", () => {
  it("alerts the offered driver's phone while the offer can be answered, without an Updates notice", async () => {
    const sent: { to: string; title: string; body: string; ttl: number; data: Record<string, string> }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
      sent.push(...JSON.parse(init.body));
      return new Response(JSON.stringify({ data: [{ status: "ok" }] }));
    }));
    try {
      const { t, tourist, d } = await setup(["driver01", "driver02"]);
      const token = "ExponentPushToken[driver01phone]";
      await d.driver01!.mutation(api.push.register, { token, platform: "android" });
      const bookingId = await bookAndPay(tourist);
      const offer = (await home(d.driver01!)).offer!;
      expect(offer.bookingId).toBe(bookingId);
      sent.length = 0;

      await t.action(internal.push.sendOffer, { offerId: offer.offerId });
      expect(sent).toMatchObject([{ to: token, title: "New ride offer", ttl: 30, data: { bookingId, offerId: offer.offerId } }]);
      expect(sent[0]!.body).toMatch(/Answer within 30 seconds\.$/);
      const scheduled = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.includes("sendOffer")));
      expect(scheduled).toHaveLength(1);
      const me = (await d.driver01!.query(api.me.profile, {}))!;
      const notices = await t.run((ctx) => ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).collect());
      expect(notices.filter((n) => /offer/i.test(n.title))).toEqual([]);

      // Too late: the offer has moved on to driver02, who has no phone registered.
      sent.length = 0;
      await expireWindow(t);
      await t.action(internal.push.sendOffer, { offerId: offer.offerId });
      expect(sent).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps the driver role during an open offer and removes an idle driver when switching", async () => {
    const { t, tourist, d } = await setup(["driver01"]);
    const driver = d.driver01!;
    const profile = (await driver.query(api.me.profile, {}))!;
    await t.run((ctx) => ctx.db.patch("profiles", profile._id, { roles: ["driver", "tourist"] }));
    const idle = await signInAs(t, "driver02");
    const idleProfile = (await idle.query(api.me.profile, {}))!;
    await t.run((ctx) => ctx.db.patch("profiles", idleProfile._id, { roles: ["driver", "tourist"] }));
    await idle.mutation(api.dispatch.goOnline, {});
    await idle.mutation(api.me.switchRole, { role: "tourist" });
    expect(await rideLine(t)).not.toContain("driver02");
    await bookAndPay(tourist);
    await expect(driver.mutation(api.me.switchRole, { role: "tourist" })).rejects.toThrow(/driver_role_busy/);
    expect((await driver.query(api.me.profile, {}))?.activeRole).toBe("driver");
  });

  it("checks driver eligibility separately for each passenger in the same dispatch batch", async () => {
    const { t, tourist } = await setup([]);
    const other = await signUpTourist(t, "separate-passenger@example.com");
    const driver = await signInAs(t, "driver01");
    const profile = (await driver.query(api.me.profile, {}))!;
    const blocked = await bookAndPay(tourist);
    const eligible = await bookAndPay(other);
    await t.run(async (ctx) => {
      const booking = (await ctx.db.get("bookings", blocked))!;
      const record = (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).unique())!;
      await ctx.db.insert("reports", { tenantId: booking.tenantId, bookingId: null, reporterId: booking.touristId, driverId: record._id, serious: true, category: "unsafe_driving", text: "", photoIds: [], status: "open" });
    });
    await driver.mutation(api.dispatch.goOnline, {});
    expect((await home(driver)).offer?.bookingId).toBe(eligible);
  });

  it("lets a driver sign out with an offer and immediately routes it to the next driver", async () => {
    const { tourist, d } = await setup(["driver01", "driver02"]);
    const bookingId = await bookAndPay(tourist);
    expect((await home(d.driver01!)).offer?.bookingId).toBe(bookingId);
    await d.driver01!.mutation(api.dispatch.checkOut, { releaseOffer: true });
    expect(await home(d.driver01!)).toMatchObject({ checkedIn: false, offer: null });
    expect((await home(d.driver02!)).offer?.bookingId).toBe(bookingId);
  });

  it("TC-D-04-01 the first driver in line gets the offer, with the 30 s window", async () => {
    const { tourist, d } = await setup(["driver01", "driver02", "driver03"]);
    await bookAndPay(tourist);
    const a = await home(d.driver01!);
    expect(a.offer).toMatchObject({ destinationName: "Patar Beach", fare: pesos(50), feeShare: pesos(5) });
    expect(a.offer!.expiresAt - a.offer!.createdAt).toBeGreaterThanOrEqual(29_000);
    expect((await home(d.driver02!)).offer).toBeNull();
  });

  it("a decline with a free skip keeps the driver's place; the next driver gets the offer", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02", "driver03"]);
    await bookAndPay(tourist);
    const a = await home(d.driver01!);
    await d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: false });
    expect(await rideLine(t)).toEqual(["driver01", "driver02", "driver03"]);
    expect((await home(d.driver01!)).skipsLeft).toBe(2);
    expect((await home(d.driver02!)).offer).not.toBeNull();
  });

  it("TC-D-04-02 a decline with no free skips left moves the driver to the back", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02", "driver03"]);
    await t.run(async (ctx) => {
      const q = await ctx.db.query("queues").filter((x) => x.eq(x.field("rotation"), "ride")).unique();
      await ctx.db.patch("queues", q!._id, { skipsUsed: { [q!.line[0]!]: 3 }, skipsDate: today() });
    });
    await bookAndPay(tourist);
    const a = await home(d.driver01!);
    await d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: false });
    expect(await rideLine(t)).toEqual(["driver02", "driver03", "driver01"]);
    expect((await home(d.driver02!)).offer).not.toBeNull();
  });

  it("TC-D-04-03 no answer in 30 s counts as a pass and the next driver gets the offer", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02"]);
    await bookAndPay(tourist);
    expect((await home(d.driver01!)).offer).not.toBeNull();
    await expireWindow(t);
    expect((await home(d.driver01!)).offer).toBeNull();
    expect((await home(d.driver01!)).skipsLeft).toBe(2);
    expect((await home(d.driver02!)).offer).not.toBeNull();
  });

  it("TC-D-04-04 responding after the window is rejected", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02"]);
    const dispatcher = await signInAs(t, "dispatcher");
    await bookAndPay(tourist);
    const a = await home(d.driver01!);
    vi.advanceTimersByTime(30_500); // window passed, expiry job not run yet
    await expect(d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: true })).rejects.toThrow(/offer_expired/);
    await expect(d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: false })).rejects.toThrow(/offer_expired/);
    await expect(dispatcher.mutation(api.dispatch.declineForDriver, { offerId: a.offer!.offerId })).rejects.toThrow(/offer_expired/);
  });

  it("accepting assigns the driver, takes them out of both lines and tells the tourist", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02"]);
    const bookingId = await bookAndPay(tourist);
    const a = await home(d.driver01!);
    await d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: true });
    const b = await tourist.query(api.bookings.get, { bookingId });
    expect(b).toMatchObject({ status: "accepted", driver: { name: "Ricardo Del Mar", plate: "BLN 1001" } });
    expect(await rideLine(t)).toEqual(["driver02"]);
    expect((await home(d.driver01!)).trip).toMatchObject({ bookingId, touristFirstName: "Marc" });
    expect((await tourist.query(api.notifications.mine, {})).some((n) => n.title === "Driver assigned!")).toBe(true);
    await expireWindow(t); // the old expiry job must be a no-op
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("accepted");
  });

  it("TC-P1-06-06 two bookings at once go to two different drivers", async () => {
    const { tourist, d } = await setup(["driver01", "driver02"]);
    await bookAndPay(tourist, "patar");
    await bookAndPay(tourist, "falls");
    const [a, b] = [await home(d.driver01!), await home(d.driver02!)];
    expect(a.offer?.destinationName).toBe("Patar Beach");
    expect(b.offer?.destinationName).toBe("Bolinao Falls");
  });

  it("accepting a different booking resumes a waiting booking in the next round", async () => {
    const { tourist, d } = await setup(["driver01", "driver02"]);
    const first = await bookAndPay(tourist, "patar");
    const second = await bookAndPay(tourist, "falls");
    await d.driver02!.mutation(api.dispatch.respond, { offerId: (await home(d.driver02!)).offer!.offerId, accept: false });
    expect((await home(d.driver02!)).offer).toBeNull();
    expect((await home(d.driver01!)).offer?.bookingId).toBe(first);

    await d.driver01!.mutation(api.dispatch.respond, { offerId: (await home(d.driver01!)).offer!.offerId, accept: true });
    expect((await home(d.driver02!)).offer?.bookingId).toBe(second);
  });

  it("a booking that was already offered waits while the line is empty instead of being cancelled", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02"]);
    const first = await bookAndPay(tourist, "patar");
    const second = await bookAndPay(tourist, "falls");
    // driver02 passes on the second ride and goes off duty; driver01 still holds the first offer.
    await d.driver02!.mutation(api.dispatch.respond, { offerId: (await home(d.driver02!)).offer!.offerId, accept: false });
    await d.driver02!.mutation(api.dispatch.checkOut, {});
    // driver01 takes the first ride and leaves the line: nobody is left.
    await d.driver01!.mutation(api.dispatch.respond, { offerId: (await home(d.driver01!)).offer!.offerId, accept: true });
    expect((await tourist.query(api.bookings.get, { bookingId: first })).status).toBe("accepted");
    expect((await tourist.query(api.bookings.get, { bookingId: second })).status).toBe("offering");

    const late = await signInAs(t, "driver03");
    await late.mutation(api.dispatch.goOnline, {});
    expect((await home(late)).offer?.bookingId).toBe(second);
  });

  it("with nobody checked in the booking waits, and the first driver to check in gets it", async () => {
    const { t, tourist } = await setup([]);
    const bookingId = await bookAndPay(tourist);
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("offering");
    const late = await signInAs(t, "driver05");
    await late.mutation(api.dispatch.goOnline, {});
    expect((await home(late)).offer?.bookingId).toBe(bookingId);
  });

  it("after everyone passes in every round the booking is cancelled and the fee goes back to the method", async () => {
    const { t, tourist, d } = await setup(["driver01"]);
    const bookingId = await bookAndPay(tourist);
    for (let round = 0; round < 2; round++) {
      const a = await home(d.driver01!);
      expect(a.offer).not.toBeNull();
      await d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: false });
    }
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("cancelled");
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
    const payment = await t.run((ctx) => ctx.db.query("payments").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).first());
    expect(payment?.refund).toMatchObject({ toMethod: pesos(10), toCredit: 0 });
    expect((await home(d.driver01!)).offer).toBeNull();
  });

  it("tour bookings are offered from the tour rotation", async () => {
    const { t, tourist } = await setup([]);
    const bookingId = await t.run(async (ctx) => {
      const ride = await ctx.db.query("bookings").first();
      void ride;
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
      const terminal = await ctx.db.query("terminals").first();
      const tour = await ctx.db.query("tours").first();
      return await ctx.db.insert("bookings", {
        tenantId: p!.tenantId, touristId: p!._id, terminalId: terminal!._id, kind: "tour", status: "offering", pickup: "Terminal",
        destinationSlug: null, tourId: tour!._id,
        quote: { fare: pesos(1500), bookingFee: pesos(100), deposit: 0, total: pesos(1600), driverShare: pesos(1500), platformShare: pesos(100), fareTableVersion: 1, settingsVersion: 1 },
        driverId: null, tripCode: "BLN-TOUR",
      });
    });
    void tourist;
    const driver = await signInAs(t, "driver02");
    await driver.mutation(api.dispatch.goOnline, {});
    expect((await home(driver)).offer).toMatchObject({ bookingId, rotation: "tour", kind: "tour" });
  });

  it("a suspended driver in line is skipped", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02"]);
    await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique();
      await ctx.db.patch("profiles", p!._id, { suspended: true });
    });
    await bookAndPay(tourist);
    expect((await home(d.driver02!)).offer).not.toBeNull();
  });

  it("an ineligible driver in line does not block the next round or cancellation", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02"]);
    await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique();
      await ctx.db.patch("profiles", p!._id, { suspended: true });
    });
    const bookingId = await bookAndPay(tourist);
    for (let round = 0; round < 2; round++) {
      const { offer } = await home(d.driver02!);
      expect(offer?.bookingId).toBe(bookingId);
      await d.driver02!.mutation(api.dispatch.respond, { offerId: offer!.offerId, accept: false });
    }
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("cancelled");
  });

  it("cancelling while offered frees the driver without using a skip", async () => {
    const { tourist, d } = await setup(["driver01"]);
    const first = await bookAndPay(tourist, "patar");
    const second = await bookAndPay(tourist, "falls");
    expect((await home(d.driver01!)).offer?.bookingId).toBe(first);
    await tourist.mutation(api.bookings.cancel, { bookingId: first });
    const h = await home(d.driver01!);
    expect(h.offer?.bookingId).toBe(second);
    expect(h.skipsLeft).toBe(3);
  });
});

describe("P1-10 driver cancels an accepted trip", () => {
  it("TC-P1-10-02 the trip goes to the next driver in rotation and counts against the canceller", async () => {
    const { t, tourist, d } = await setup(["driver01", "driver02"]);
    const bookingId = await bookAndPay(tourist);
    await d.driver01!.mutation(api.dispatch.respond, { offerId: (await home(d.driver01!)).offer!.offerId, accept: true });
    await d.driver01!.mutation(api.dispatch.cancelTrip, { bookingId });

    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "offering", driver: null });
    expect((await home(d.driver02!)).offer?.bookingId).toBe(bookingId);
    expect((await home(d.driver01!)).trip).toBeNull();
    const events = await t.run((ctx) => ctx.db.query("tripEvents").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).collect());
    expect(events.map((e) => e.type)).toEqual(["driver_cancelled"]);
    const inbox = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    expect(inbox).toContain("Finding you another driver");
    // The tourist keeps their paid fee: nothing was credited back.
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);

    // The canceller can check in again, at the back of the line.
    await d.driver01!.mutation(api.dispatch.goOnline, {});
    expect(await rideLine(t)).toEqual(["driver02", "driver01"]);
  });

  it("a trip under way cannot be cancelled, and nobody else can cancel the driver's trip", async () => {
    const { tourist, d } = await setup(["driver01", "driver02"]);
    const bookingId = await bookAndPay(tourist);
    await d.driver01!.mutation(api.dispatch.respond, { offerId: (await home(d.driver01!)).offer!.offerId, accept: true });
    await expect(d.driver02!.mutation(api.dispatch.cancelTrip, { bookingId })).rejects.toThrow(/booking_not_found/);
    const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
    await d.driver01!.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), tripCode, clientEventId: "c-start" });
    await expect(d.driver01!.mutation(api.dispatch.cancelTrip, { bookingId })).rejects.toThrow(/cannot_cancel_trip/);
  });

  it("TC-P1-10-03 a third cancel within 7 days alerts the admins", async () => {
    const { t, tourist, d } = await setup(["driver01"]);
    const adminInbox = () => t.run(async (ctx) => {
      const admin = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "admin")).unique())!;
      return (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", admin._id)).collect()).map((n) => n.title);
    });
    for (let i = 0; i < 3; i++) {
      expect(await adminInbox()).not.toContain("Driver cancels to review");
      const bookingId = await bookAndPay(tourist);
      await d.driver01!.mutation(api.dispatch.respond, { offerId: (await home(d.driver01!)).offer!.offerId, accept: true });
      await d.driver01!.mutation(api.dispatch.cancelTrip, { bookingId });
      await tourist.mutation(api.bookings.cancel, { bookingId });
      await d.driver01!.mutation(api.dispatch.goOnline, {});
    }
    expect(await adminInbox()).toContain("Driver cancels to review");
  });
});

describe("D-04 security", () => {
  it("a driver cannot answer someone else's offer", async () => {
    const { tourist, d } = await setup(["driver01", "driver02"]);
    await bookAndPay(tourist);
    const a = await home(d.driver01!);
    await expect(d.driver02!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: true })).rejects.toThrow(/offer_not_found/);
  });

  it("tourists cannot use driver or dispatcher functions", async () => {
    const { tourist, d } = await setup(["driver01"]);
    await bookAndPay(tourist);
    const a = await home(d.driver01!);
    await expect(tourist.mutation(api.dispatch.goOnline, {})).rejects.toThrow(/forbidden/);
    await expect(tourist.mutation(api.dispatch.acceptForDriver, { offerId: a.offer!.offerId })).rejects.toThrow(/forbidden/);
    await expect(tourist.query(api.dispatch.board, { onDate: today() })).rejects.toThrow(/forbidden/);
  });

  it("drivers go online without a terminal code; old check-in calls ask for an update", async () => {
    const { t } = await setup([]);
    const driver = await signInAs(t, "driver01");
    await expect(driver.mutation(api.dispatch.checkIn, { terminalCode: TERMINAL })).rejects.toThrow(/driver_update_required/);
    await expect(driver.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL })).rejects.toThrow(/driver_update_required/);
    await driver.mutation(api.dispatch.goOnline, {});
    expect((await home(driver)).checkedIn).toBe(true);
    await driver.mutation(api.dispatch.checkOut, {});
    expect((await home(driver)).checkedIn).toBe(false);
  });

  it("creates the dispatch area when the first driver goes online", async () => {
    const { t } = await setup([]);
    await t.run(async (ctx) => {
      for (const q of await ctx.db.query("queues").take(10)) await ctx.db.delete("queues", q._id);
      for (const x of await ctx.db.query("terminals").take(10)) await ctx.db.delete("terminals", x._id);
    });
    const driver = await signInAs(t, "driver01");
    expect((await home(driver)).checkedIn).toBe(false);
    await driver.mutation(api.dispatch.goOnline, {});
    expect((await home(driver)).position.ride).toBe(1);
    expect(await t.run(async (ctx) => (await ctx.db.query("terminals").take(10)).length)).toBe(1);
  });

  it("a driver cannot go off duty while holding an offer", async () => {
    const { tourist, d } = await setup(["driver01"]);
    await bookAndPay(tourist);
    await expect(d.driver01!.mutation(api.dispatch.checkOut, {})).rejects.toThrow(/respond_to_offer_first/);
  });
});

describe("D-05 trip by code", () => {
  async function accepted() {
    const ctx = await setup(["driver01"]);
    const bookingId = await bookAndPay(ctx.tourist);
    const a = await home(ctx.d.driver01!);
    await ctx.d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: true });
    const code = (await ctx.tourist.query(api.bookings.get, { bookingId })).tripCode;
    return { ...ctx, bookingId, code };
  }

  it("TC-D-05-02 a wrong trip code is rejected", async () => {
    const { tourist, d, bookingId } = await accepted();
    expect(await d.driver01!.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), tripCode: "BLN-0000", clientEventId: "e1" })).toEqual({ wrongTripCode: { attemptsLeft: 4, lockedUntil: null } });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("accepted");
  });

  it("trip codes cannot be guessed: 5 wrong tries lock the booking for 10 minutes and warn the tourist", async () => {
    const { t, tourist, d, bookingId, code } = await accepted();
    const attempt = async (tripCode: string, n: number) => d.driver01!.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), tripCode, clientEventId: `guess-${n}` });
    for (let i = 1; i <= 4; i++) expect((await attempt("BLN-0000", i))?.wrongTripCode.attemptsLeft).toBe(5 - i);
    expect((await attempt("BLN-0000", 5))?.wrongTripCode.lockedUntil).toBeGreaterThan(Date.now());
    // Even the right code is refused while locked.
    await expect(attempt(code, 6)).rejects.toThrow(/trip_code_locked/);
    expect((await tourist.query(api.notifications.mine, {}))[0]!.title).toBe("Wrong trip codes entered");
    await t.run(async (ctx) => ctx.db.patch("bookings", bookingId, { tripCodeLockedUntil: Date.now() - 1 }));
    expect(await attempt(code, 7)).toBeNull();
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("in_progress");
  });

  it("start with the right code (any case), end, and earnings show ₱50 cash + ₱5 fee share", async () => {
    const { tourist, d, bookingId, code } = await accepted();
    const previousTripCount = (await home(d.driver01!)).driver.tripCount;
    await d.driver01!.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), tripCode: code.toLowerCase(), clientEventId: "e1" });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("in_progress");
    await d.driver01!.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), clientEventId: "e2" });
    await d.driver01!.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), clientEventId: "e2" }); // retry after lost signal: no-op
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("completed");
    const h = await home(d.driver01!);
    expect(h.today).toEqual({ trips: 1, cashFares: pesos(50), feeShare: pesos(5) });
    expect(h.driver.tripCount).toBe(previousTripCount + 1);
    expect(h.trip).toBeNull();
    expect(h.checkedIn).toBe(false); // checks in again for the next booking
  });

  it("credits earnings on the Manila completion date for current and older event records", async () => {
    vi.setSystemTime(new Date("2026-11-27T15:59:59Z"));
    const { t, d, bookingId, code } = await accepted();
    const client = d.driver01!;
    await client.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(client, bookingId), tripCode: code, clientEventId: "start-midnight" });
    vi.setSystemTime(new Date("2026-11-27T16:00:01Z"));
    await client.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(client, bookingId), clientEventId: "end-midnight" });
    expect((await client.query(api.dispatch.driverHome, { onDate: "2026-11-27" })).today.trips).toBe(0);
    expect((await home(client)).today.trips).toBe(1);

    await t.run(async (ctx) => {
      const event = await ctx.db.query("tripEvents").withIndex("by_clientEventId", (q) => q.eq("clientEventId", "end-midnight")).unique();
      await ctx.db.patch("tripEvents", event!._id, { driverId: undefined });
    });
    expect((await home(client)).today.trips).toBe(1);
  });

  it("another driver cannot start someone else's trip", async () => {
    const { t, bookingId, code } = await accepted();
    const other = await signInAs(t, "driver02");
    await expect(other.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(other, bookingId), tripCode: code, clientEventId: "x" })).rejects.toThrow(/booking_not_found/);
  });

  it("a driver on a trip cannot check in again until it ends", async () => {
    const { d } = await accepted();
    await expect(d.driver01!.mutation(api.dispatch.goOnline, {})).rejects.toThrow(/on_a_trip/);
  });
});

describe("D-06 dispatcher (assisted mode)", () => {
  it("TC-D-06-01 the dispatcher accepts, starts with the trip code, and confirms cash for a driver without a smartphone", async () => {
    const { t, tourist } = await setup([]);
    const dispatcher = await signInAs(t, "dispatcher");
    const driver05 = await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver05")).unique();
      return (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", p!._id)).unique())!;
    });
    expect(driver05.hasSmartphone).toBe(false);
    await dispatcher.mutation(api.dispatch.dispatcherCheckIn, { driverId: driver05._id });
    const bookingId = await bookAndPay(tourist);

    const board = await dispatcher.query(api.dispatch.board, { onDate: today() });
    const row = board.rideLine[0]!;
    expect(row).toMatchObject({ driverId: driver05._id, hasSmartphone: false, offer: { bookingId } });
    await dispatcher.mutation(api.dispatch.acceptForDriver, { offerId: row.offer!.offerId as Id<"offers"> });

    const offer = await t.run((ctx) => ctx.db.get("offers", row.offer!.offerId as Id<"offers">));
    expect(offer!.response).toBe("accepted");
    expect(offer!.acceptedByDispatcherId).not.toBeNull();
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("accepted");
    const after = await dispatcher.query(api.dispatch.board, { onDate: today() });
    expect(after.onTrip).toMatchObject([{ driverId: driver05._id, assisted: true }]);

    const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
    const start = { bookingId, tripCode, clientEventId: "dispatcher-start" };
    const end = { bookingId, cashReceived: true, clientEventId: "dispatcher-end" };
    await expect(tourist.mutation(api.dispatch.startTripForDriver, start)).rejects.toThrow(/forbidden/);
    await expect(dispatcher.mutation(api.dispatch.endTripForDriver, end)).rejects.toThrow(/cannot_end/);
    expect(await dispatcher.mutation(api.dispatch.startTripForDriver, { ...start, tripCode: "WRONG" })).toMatchObject({ wrongTripCode: { attemptsLeft: 4 } });
    await dispatcher.mutation(api.dispatch.startTripForDriver, start);
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("in_progress");
    await expect(dispatcher.mutation(api.dispatch.endTripForDriver, { ...end, cashReceived: false })).rejects.toThrow(/cash_confirmation_required/);
    await dispatcher.mutation(api.dispatch.endTripForDriver, end);
    await dispatcher.mutation(api.dispatch.endTripForDriver, end);
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("completed");
    expect((await t.run((ctx) => ctx.db.get("drivers", driver05._id)))!.tripCount).toBe(driver05.tripCount + 1);
  });

  it("dispatcher trip controls are unavailable for a smartphone driver", async () => {
    const { t, tourist, d } = await setup(["driver01"]);
    const dispatcher = await signInAs(t, "dispatcher");
    const bookingId = await bookAndPay(tourist);
    await dispatcher.mutation(api.dispatch.acceptForDriver, { offerId: (await home(d.driver01!)).offer!.offerId });
    const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
    expect((await dispatcher.query(api.dispatch.board, { onDate: today() })).onTrip[0]?.assisted).toBe(false);
    await expect(dispatcher.mutation(api.dispatch.startTripForDriver, { bookingId, tripCode, clientEventId: "dispatcher-start" })).rejects.toThrow(/not_an_assisted_trip/);
  });

  it("the board shows open bookings waiting for a driver", async () => {
    const { t, tourist } = await setup([]);
    const dispatcher = await signInAs(t, "dispatcher");
    await bookAndPay(tourist);
    const board = await dispatcher.query(api.dispatch.board, { onDate: today() });
    expect(board.openBookings).toHaveLength(1);
    expect(board.offDuty.length).toBe(15);
  });

  it("drivers cannot see the dispatcher board", async () => {
    const { d } = await setup(["driver01"]);
    await expect(d.driver01!.query(api.dispatch.board, { onDate: today() })).rejects.toThrow(/forbidden/);
  });
});

describe("driver activity (web driver dashboard)", () => {
  it("shows the driver's own recent offers and ratings, without tourist names; other roles are refused", async () => {
    const { t, tourist, d } = await setup(["driver01"]);
    const bookingId = await bookAndPay(tourist);
    const a = await home(d.driver01!);
    await d.driver01!.mutation(api.dispatch.respond, { offerId: a.offer!.offerId, accept: true });
    const code = (await tourist.query(api.bookings.get, { bookingId })).tripCode;
    await d.driver01!.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), tripCode: code, clientEventId: "a1" });
    await d.driver01!.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(d.driver01!, bookingId), clientEventId: "a2" });
    await tourist.mutation(api.reviews.create, { bookingId, rating: 5, comment: "Clean tricycle." });
    const activity = await d.driver01!.query(api.dispatch.driverActivity, {});
    expect(activity.recentOffers).toMatchObject([{ response: "accepted", destinationName: "Patar Beach" }]);
    expect(activity.recentReviews).toEqual([expect.objectContaining({ rating: 5, comment: "Clean tricycle." })]);
    expect(JSON.stringify(activity)).not.toContain("Marc");
    await expect(tourist.query(api.dispatch.driverActivity, {})).rejects.toThrow(/forbidden/);
    void t;
  });
});
