import { pesos } from "@kadao/core";
import { assert, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + 8 * 3600 * 1000 + n * 86_400_000).toISOString().slice(0, 10);
type Client = Awaited<ReturnType<typeof signInAs>>;

const guideNamed = async (c: Client | TestBackend, name: string) => (await c.query(api.guides.list, { tenantSlug: "bolinao", onDate: today() })).find((g) => g.name === name);
const hourly = (hours: number, photoAddOn = false) => ({ kind: "hourly" as const, hours, photoAddOn });

async function setup() {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const lorna = await signInAs(t, "guide01");
  const lornaId = (await guideNamed(t, "Lorna Castro"))!._id;
  return { t, tourist, lorna, lornaId };
}

describe("P2-01 guides: verification and listing", () => {
  it("TC-P2-01-01 an unverified guide is not listed (or bookable); verified ones are", async () => {
    const t = await seededBackend();
    const names = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: today() })).map((g) => g.name);
    expect(names).toEqual(["Lorna Castro", "Ramil Santos"]);
    const ivy = await t.run(async (ctx) => (await ctx.db.query("guides").collect()).find((g) => g.status === "pending")!);
    expect(await t.query(api.guides.get, { guideId: ivy._id, onDate: today() })).toBeNull();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.guides.request, { guideId: ivy._id, date: plusDays(1), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" })).rejects.toThrow(/guide_not_available/);
  });

  it("TC-P2-01-02 a guide whose certificate expired stays listed without the badge, and is told once", async () => {
    const { t, lornaId } = await setup();
    await t.run((ctx) => ctx.db.patch("guides", lornaId, { certificate: { number: "BOL-G2026-011", expiresOn: plusDays(-1) } }));
    expect(await guideNamed(t, "Lorna Castro")).toMatchObject({ certificate: null, trusted: false });
    expect(await t.query(api.guides.get, { guideId: lornaId, onDate: today() })).toMatchObject({ certificate: null });
    expect(await t.mutation(internal.guides.notifyExpiredCertificates, {})).toBe(1);
    expect(await t.mutation(internal.guides.notifyExpiredCertificates, {})).toBe(0);
  });

  it("continues certificate notices beyond the first batch", async () => {
    const { t, lornaId } = await setup();
    const expiredOn = plusDays(-1);
    const last = await t.run(async (ctx) => {
      const { _id, _creationTime, ...guide } = (await ctx.db.get("guides", lornaId))!;
      let id = lornaId;
      for (let i = 0; i < 51; i++) {
        id = await ctx.db.insert("guides", { ...guide, certificate: { number: "BOL-EXP", expiresOn: expiredOn } });
      }
      return id;
    });
    vi.useFakeTimers();
    try {
      await t.mutation(internal.guides.notifyExpiredCertificates, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await t.run((ctx) => ctx.db.get("guides", last))).toMatchObject({ expiryNotifiedOn: expiredOn });
    } finally {
      vi.useRealTimers();
    }
  });

  it("the admin approves with or without a certificate, rejects only applicants, and every change is audited", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const rows = await admin.query(api.adminPartners.guides, { onDate: today() });
    const ivy = rows.find((g) => g.name === "Ivy Mercado")!;
    const lorna = rows.find((g) => g.name === "Lorna Castro")!;
    await expect(admin.mutation(api.adminPartners.setGuideStatus, { guideId: lorna._id, status: "rejected" })).rejects.toThrow(/invalid_status_change/);
    await admin.mutation(api.adminPartners.setGuideStatus, { guideId: ivy._id, status: "approved" });
    expect(await guideNamed(t, "Ivy Mercado")).toBeDefined();
    await t.run((ctx) => ctx.db.patch("guides", lorna._id, { certificate: null, status: "pending" }));
    await admin.mutation(api.adminPartners.setGuideStatus, { guideId: lorna._id, status: "approved" });
    expect(await guideNamed(t, "Lorna Castro")).toMatchObject({ certificate: null });
    expect(await t.run((ctx) => ctx.db.query("auditLog").collect())).toEqual([ivy._id, lorna._id].map((entityId) => expect.objectContaining({ action: "guide.set_status", entityId })));
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.query(api.adminPartners.guides, { onDate: today() })).rejects.toThrow(/forbidden/);
  });

  it("tourists book a guide who has no certificate (decided 2026-12-17)", async () => {
    const { t, tourist, lorna, lornaId } = await setup();
    await t.run((ctx) => ctx.db.patch("guides", lornaId, { certificate: null }));
    const free = (await t.query(api.guides.get, { guideId: lornaId, onDate: today() }))!.freeDates.find((d) => d > today())!;
    const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: free, startTime: "09:00", groupSize: 2, request: hourly(2), note: "" });
    await lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true, itinerary: "Caves" });
    expect(await t.run((ctx) => ctx.db.get("guideBookings", id))).toMatchObject({ status: "accepted" });
  });

  it("a new certificate keeps the guide listed; the badge waits for the admin's check", async () => {
    const { t, lorna, lornaId } = await setup();
    await lorna.mutation(api.guides.submitCertificate, { number: "BOL-G2027-011", expiresOn: plusDays(400) });
    expect(await guideNamed(t, "Lorna Castro")).toMatchObject({ certificate: null });
    expect(await lorna.query(api.guides.dashboard, { onDate: today() })).toMatchObject({ status: "approved", listed: true, certificateUnchecked: true });
    const admin = await signInAs(t, "admin");
    await admin.mutation(api.adminPartners.setGuideStatus, { guideId: lornaId, status: "approved" });
    expect(await guideNamed(t, "Lorna Castro")).toMatchObject({ certificate: { number: "BOL-G2027-011" } });
  });

  it("returns an empty dashboard when the guide account has no linked listing", async () => {
    const { t, lorna, lornaId } = await setup();
    await t.run((ctx) => ctx.db.delete("guides", lornaId));
    expect(await lorna.query(api.guides.dashboard, { onDate: today() })).toBeNull();
  });
});

describe("P2-02 guide booking", () => {
  it("TC-P2-02-01 a day the guide did not open, or already booked, is refused", async () => {
    const { tourist, lorna, lornaId } = await setup();
    await lorna.mutation(api.guides.setDay, { date: plusDays(30), available: false });
    await expect(tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(30), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" })).rejects.toThrow(/guide_unavailable_on_date/);
    const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(2), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" });
    await lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true });
    await expect(tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(2), startTime: "13:00", groupSize: 1, request: hourly(1), note: "" })).rejects.toThrow(/guide_unavailable_on_date/);
    expect((await tourist.query(api.guides.get, { guideId: lornaId, onDate: today() }))!.freeDates).not.toContain(plusDays(2));
  });

  it("TC-P2-02-02 the quote is computed on the server: one line for the package, two for hourly with photographer", async () => {
    const { t, tourist, lornaId } = await setup();
    await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(3), startTime: "08:00", groupSize: 4, request: { kind: "fullDay" }, note: "" });
    await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(4), startTime: "08:00", groupSize: 4, request: hourly(3, true), note: "" });
    const mine = await tourist.query(api.guides.myBookings, {});
    expect(mine.find((b) => b.date === plusDays(3))!.quote).toEqual({ lines: [{ label: "Full-day package (photos included)", amount: pesos(2500) }], total: pesos(2500) });
    expect(mine.find((b) => b.date === plusDays(4))!.quote.lines).toHaveLength(2);
    expect(mine.find((b) => b.date === plusDays(4))!.quote.total).toBe(pesos(1450));
    const ramil = (await guideNamed(t, "Ramil Santos"))!;
    const weekend = (await tourist.query(api.guides.get, { guideId: ramil._id, onDate: today() }))!.freeDates.find((date) => date > today())!;
    await expect(tourist.mutation(api.guides.request, { guideId: ramil._id, date: weekend, startTime: "08:00", groupSize: 2, request: hourly(2, true), note: "" })).rejects.toThrow(/guide_option_unavailable/);
  });

  it("enforces start times, keeps a completed day booked, and lets each tourist rate once", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(`${today()}T08:00:00+08:00`));
      const { t, tourist, lorna, lornaId } = await setup();
      await lorna.mutation(api.guides.setDay, { date: today(), available: true });
      await expect(tourist.mutation(api.guides.request, { guideId: lornaId, date: today(), startTime: "07:00", groupSize: 2, request: hourly(2), note: "" })).rejects.toThrow(/request_expired/);
      const early = await tourist.mutation(api.guides.request, { guideId: lornaId, date: today(), startTime: "08:15", groupSize: 2, request: hourly(2), note: "" });
      vi.setSystemTime(new Date(`${today()}T08:30:00+08:00`));
      await expect(lorna.mutation(api.guides.respond, { guideBookingId: early, accept: true })).rejects.toThrow(/request_expired/);
      const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: today(), startTime: "09:00", groupSize: 3, request: hourly(4, true), note: "Kids aged 8 and 10." });
      const dash = await lorna.query(api.guides.dashboard, { onDate: today() });
      assert(dash);
      expect(dash.requests).toEqual(expect.arrayContaining([expect.objectContaining({ _id: id, touristFirstName: "Marc", note: "Kids aged 8 and 10." })]));
      await lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true, itinerary: "Patar 9:00, lighthouse 11:00, lunch, cave 14:00." });
      expect((await tourist.query(api.guides.myBookings, {}))[0]).toMatchObject({ status: "accepted", itinerary: "Patar 9:00, lighthouse 11:00, lunch, cave 14:00." });
      expect((await lorna.query(api.guides.dashboard, { onDate: today() }))?.calendar[0]).toEqual({ date: today(), state: "booked" });
      await expect(lorna.mutation(api.guides.setDay, { date: today(), available: false })).rejects.toThrow(/day_booked/);
      await expect(tourist.mutation(api.guides.review, { guideBookingId: id, rating: 5, comment: "" })).rejects.toThrow(/cannot_rate/);
      await expect(lorna.mutation(api.guides.complete, { guideBookingId: id })).rejects.toThrow(/cannot_complete/);
      vi.setSystemTime(new Date(`${today()}T13:01:00+08:00`));
      await lorna.mutation(api.guides.complete, { guideBookingId: id });
      expect((await tourist.query(api.guides.get, { guideId: lornaId, onDate: today() }))!.freeDates).not.toContain(today());
      await expect(tourist.mutation(api.guides.request, { guideId: lornaId, date: today(), startTime: "15:00", groupSize: 2, request: hourly(1), note: "" })).rejects.toThrow(/guide_unavailable_on_date/);
      await tourist.mutation(api.guides.review, { guideBookingId: id, rating: 5, comment: "Great with the kids." });
      await expect(tourist.mutation(api.guides.review, { guideBookingId: id, rating: 4, comment: "" })).rejects.toThrow(/already_rated/);
      const after = await lorna.query(api.guides.dashboard, { onDate: today() });
      assert(after);
      expect(after.toursServed).toBe(19);
      expect(after.monthEarnings).toBe(pesos(1850));
      await lorna.mutation(api.guides.replyReview, { reviewId: after.reviews[0]!._id, reply: "Salamat!" });
      expect((await tourist.query(api.guides.get, { guideId: lornaId, onDate: today() }))!.reviews[0]).toMatchObject({ comment: "Great with the kids.", reply: "Salamat!" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("rechecks the availability record before accepting an existing request", async () => {
    const { tourist, lorna, lornaId } = await setup();
    const date = plusDays(2);
    const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date, startTime: "09:00", groupSize: 2, request: hourly(2), note: "" });
    await lorna.mutation(api.guides.setDay, { date, available: false });
    await expect(lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true })).rejects.toThrow(/guide_unavailable_on_date/);
  });

  it("checks occupied days and declines requests beyond the old first-page boundary", async () => {
    const { t, tourist, lorna, lornaId } = await setup();
    const args = { guideId: lornaId, date: plusDays(2), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" };
    const original = await tourist.mutation(api.guides.request, args);
    const { choice, competing } = await t.run(async (ctx) => {
      const { _id, _creationTime, ...booking } = (await ctx.db.get("guideBookings", original))!;
      for (let i = 0; i < 50; i++) await ctx.db.insert("guideBookings", { ...booking, status: "declined" });
      const choice = await ctx.db.insert("guideBookings", booking);
      let competing = original;
      for (let i = 0; i < 51; i++) competing = await ctx.db.insert("guideBookings", booking);
      return { choice, competing };
    });
    vi.useFakeTimers();
    try {
      await lorna.mutation(api.guides.respond, { guideBookingId: choice, accept: true });
      await expect(tourist.mutation(api.guides.request, args)).rejects.toThrow(/guide_unavailable_on_date/);
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await t.run((ctx) => ctx.db.get("guideBookings", competing))).toMatchObject({ status: "declined" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("only the right people can act: other roles, other guides and other tourists are refused", async () => {
    const { t, tourist, lorna, lornaId } = await setup();
    const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(2), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" });
    const ramil = await signInAs(t, "guide02");
    await expect(ramil.mutation(api.guides.respond, { guideBookingId: id, accept: true })).rejects.toThrow(/request_not_found/);
    await expect(tourist.query(api.guides.dashboard, { onDate: today() })).rejects.toThrow(/forbidden/);
    await expect(lorna.mutation(api.guides.request, { guideId: lornaId, date: plusDays(2), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" })).rejects.toThrow(/forbidden/);
    const stranger = await signUpTourist(t, "stranger@example.com");
    await expect(stranger.mutation(api.guides.cancel, { guideBookingId: id })).rejects.toThrow(/booking_not_found/);
    // Prices are the guide's to set, within bounds.
    await expect(lorna.mutation(api.guides.updateProfile, { bio: "x", specialties: [], rates: { hourly: -1, photoAddOn: null, fullDayPackage: null }, visible: true })).rejects.toThrow(/invalid_rates/);
    // A paused guide is not listed.
    await lorna.mutation(api.guides.updateProfile, { bio: "x", specialties: [], rates: { hourly: pesos(400), photoAddOn: null, fullDayPackage: null }, visible: false });
    expect(await guideNamed(t, "Lorna Castro")).toBeUndefined();
  });

  it("requests are limited per tourist and guide, and dates must be real and within 60 days", async () => {
    const { t, tourist, lornaId } = await setup();
    const ids: Id<"guideBookings">[] = [];
    for (let i = 1; i <= 3; i++) ids.push(await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(i), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" }));
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...booking } = (await ctx.db.get("guideBookings", ids[0]!))!;
      for (let i = 0; i < 101; i++) await ctx.db.insert("guideBookings", { ...booking, status: "declined" });
    });
    await expect(tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(5), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" })).rejects.toThrow(/too_many_open_requests/);
    await expect(tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(61), startTime: "09:00", groupSize: 2, request: hourly(2), note: "" })).rejects.toThrow(/invalid_date/);
    await expect(tourist.mutation(api.guides.request, { guideId: lornaId, date: "2027-02-30", startTime: "09:00", groupSize: 2, request: hourly(2), note: "" })).rejects.toThrow(/invalid_date/);
  });
});
