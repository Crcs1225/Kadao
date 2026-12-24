import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

const plusDays = (n: number) => new Date(Date.now() + 8 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const hourly = { kind: "hourly" as const, hours: 2, photoAddOn: false };

describe("partner reliability (decided 2026-12-11)", () => {
  it("a guide who cancels or does not answer 3 times in 30 days is flagged to the admins", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const lorna = await signInAs(t, "guide01");
    const admin = await signInAs(t, "admin");
    const lornaId = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: plusDays(0) })).find((g) => g.name === "Lorna Castro")!._id;
    const ask = (day: number) => tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(day), startTime: "09:00", groupSize: 2, request: hourly, note: "" });
    const alerts = () => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title === "Partner to review"));

    for (const day of [3, 4]) {
      const id = await ask(day);
      await lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true });
      await lorna.mutation(api.guides.cancelByGuide, { guideBookingId: id, reason: "Family emergency today." });
    }
    expect(await alerts()).toHaveLength(0);
    expect((await admin.query(api.adminPartners.guides, { onDate: plusDays(0) })).find((g) => g._id === lornaId)?.recentStrikes).toBe(2);

    await t.mutation(internal.guides.closeUnanswered, { guideBookingId: await ask(5) });
    const sent = await alerts();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent[0]!.body).toContain("3 bookings in the last 30 days");
    // Each one is in the activity log once: who cancelled and why, or that Kadao closed it.
    const log = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((a) => a.entity === "guideBookings"));
    expect(log.map((a) => [a.action, a.detail, a.actorId !== null])).toEqual([
      ["guide_booking.cancelled_by_guide", "Family emergency today.", true],
      ["guide_booking.cancelled_by_guide", "Family emergency today.", true],
      ["guide_booking.not_answered", "", false],
    ]);
    expect((await admin.query(api.adminPartners.guides, { onDate: plusDays(0) })).find((g) => g._id === lornaId)?.recentStrikes).toBe(3);
  });

  it("a request the tourist withdraws is not held against the guide", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const lornaId = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: plusDays(0) })).find((g) => g.name === "Lorna Castro")!._id;
    const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(3), startTime: "09:00", groupSize: 2, request: hourly, note: "" });
    await tourist.mutation(api.guides.cancel, { guideBookingId: id });
    expect(await t.run((ctx) => ctx.db.query("partnerStrikes").collect())).toHaveLength(0);
  });

  it("an admin excuses a strike with a reason: it stops counting, and it is logged", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const lorna = await signInAs(t, "guide01");
    const admin = await signInAs(t, "admin");
    const lornaId = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: plusDays(0) })).find((g) => g.name === "Lorna Castro")!._id;
    const id = await tourist.mutation(api.guides.request, { guideId: lornaId, date: plusDays(3), startTime: "09:00", groupSize: 2, request: hourly, note: "" });
    await lorna.mutation(api.guides.respond, { guideBookingId: id, accept: true });
    await lorna.mutation(api.guides.cancelByGuide, { guideBookingId: id, reason: "Typhoon signal no. 2 today." });

    const [strike] = (await admin.query(api.reliability.recent, { partnerId: lornaId })).strikes;
    expect(strike).toMatchObject({ what: "Cancelled after accepting", booking: "Guided tour", excused: null });
    await expect(tourist.mutation(api.reliability.excuse, { strikeId: strike!._id, reason: "Typhoon" })).rejects.toThrow(/forbidden/);
    await expect(admin.mutation(api.reliability.excuse, { strikeId: strike!._id, reason: "" })).rejects.toThrow(/invalid_reason/);
    await admin.mutation(api.reliability.excuse, { strikeId: strike!._id, reason: "PAGASA typhoon signal 2" });

    expect((await admin.query(api.adminPartners.guides, { onDate: plusDays(0) })).find((g) => g._id === lornaId)?.recentStrikes).toBe(0);
    expect((await admin.query(api.reliability.recent, { partnerId: lornaId })).strikes[0]?.excused?.reason).toBe("PAGASA typhoon signal 2");
    expect(await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).some((a) => a.action === "partner_strike.excused"))).toBe(true);
  });
});
