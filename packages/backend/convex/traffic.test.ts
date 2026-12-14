import resendComponent from "@convex-dev/resend/test";
import { describe, expect, it } from "vitest";

import { seededBackend as seeded, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";
import { bumpTraffic } from "./lib/traffic";

/** "Traffic we send" (G-07, decided 2026-12-14). */

const TENANT = "bolinao";
async function seededBackend() {
  const t = await seeded();
  resendComponent.register(t);
  return t;
}

describe("traffic we send", () => {
  it("adds up leads, inquiries, bookings and shares per business, with the period before", async () => {
    const t = await seededBackend();
    const resortId = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", TENANT)).unique())!;
      return await ctx.db.insert("resorts", { tenantId: tenant._id, ownerId: null, name: "Casa Free", description: "Huts", rating: 0, ratingCount: 0, permit: null, facebookUrl: "facebook.com/CasaFree" });
    });
    const base = { tenantSlug: TENANT, kind: "resort" as const, listingId: resortId, via: "web" as const };
    await t.mutation(api.listingLeads.track, { ...base, event: "view", visitor: "aaaaaaaaaaaaaaaaaaaa", source: "facebook", medium: "social" });
    await t.mutation(api.listingLeads.track, { ...base, event: "view", visitor: "aaaaaaaaaaaaaaaaaaaa", source: "google", medium: "organic" });
    await t.mutation(api.listingLeads.track, { ...base, event: "view", visitor: "bbbbbbbbbbbbbbbbbbbb" });
    await t.mutation(api.listingLeads.track, { ...base, event: "contact", channel: "facebook", visitor: "bbbbbbbbbbbbbbbbbbbb" });
    await t.mutation(api.shares.visit, { tenantSlug: TENANT, kind: "resort", listingId: resortId, visitor: "cccccccccccccccccccc", medium: "copy_link" });
    const later = localDate(Date.now() + 3 * 86_400_000);
    const ask = (mobile: string) => ({ tenantSlug: TENANT, kind: "resort" as const, listingId: resortId, name: "Ana", mobile, guests: 2, consent: true, dateFrom: later });
    await t.mutation(api.listingInquiries.submit, ask("09170000001"));
    await t.mutation(api.listingInquiries.submit, ask("09170000002"));
    const admin = await signInAs(t, "admin");
    const page = (await admin.query(api.listingInquiries.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    await admin.mutation(api.listingInquiries.update, { inquiryId: page[0]!._id, status: "booked", nights: 2, amount: 400_000 });
    await admin.mutation(api.listingInquiries.update, { inquiryId: page[0]!._id, status: "booked", nights: 2, amount: 500_000 });
    await admin.mutation(api.listingInquiries.update, { inquiryId: page[1]!._id, status: "spam" });

    const today = localDate(Date.now());
    const report = await admin.query(api.traffic.table, { from: today, to: today });
    const row = report!.rows.find((r) => r.listingId === resortId)!;
    expect(row).toMatchObject({ kind: "resort", name: "Casa Free", views: 3, visitors: 2, contacts: 1, shares: 1, inquiries: 1, booked: 1, bookedValue: 500_000 });
    expect(row.sources[0]).toMatchObject({ views: 1 });
    expect(row.previous.views).toBe(0);
    await expect((await signInAs(t, "tourist")).query(api.traffic.table, { from: today, to: today })).rejects.toThrow();
  });

  it("counts a day's rides at night, the same when run again", async () => {
    const t = await seededBackend();
    const yesterday = localDate(Date.now() - 86_400_000);
    const noon = Date.parse(`${yesterday}T12:00:00+08:00`);
    const { driverId, tenantId } = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").first())!;
      const terminal = (await ctx.db.query("terminals").first())!;
      const driver = (await ctx.db.query("drivers").first())!;
      const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
      await ctx.db.insert("bookings", {
        tenantId: tenant._id, terminalId: terminal._id, touristId: tourist._id, driverId: driver._id, kind: "ride", pickup: "Terminal", destinationSlug: "patar", tourId: null,
        quote: { fare: 5000, bookingFee: 1000, deposit: 0, total: 6000, driverShare: 500, platformShare: 500, fareTableVersion: 1, settingsVersion: 1 },
        status: "completed", tripCode: "traffic-ride", finishedAt: noon,
      });
      return { driverId: driver._id, tenantId: tenant._id };
    });
    await t.mutation(internal.traffic.countDay, { tenantId, day: yesterday });
    await t.mutation(internal.traffic.countDay, { tenantId, day: yesterday });
    const rows = await t.run((ctx) => ctx.db.query("trafficDays").collect());
    const mine = rows.filter((r) => r.listingId === driverId && r.day === yesterday);
    expect(mine).toHaveLength(1);
    // Value: what the tourist paid (fare and booking fee), not the fare plus the driver's share again.
    expect(mine[0]).toMatchObject({ kind: "driver", bookings: 1, bookingValue: 6000 });
  });
  it("keeps odd link sources as plain keys", async () => {
    const t = await seededBackend();
    const row = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").first())!;
      const at = { tenantId: tenant._id, day: "2026-12-01", kind: "resort" as const, listingId: "x1" };
      await bumpTraffic(ctx, at, { views: 1 }, "__proto__/link");
      await bumpTraffic(ctx, at, { views: 1 }, "$set/link");
      return (await ctx.db.query("trafficDays").withIndex("by_listingId_and_day", (q) => q.eq("listingId", "x1").eq("day", "2026-12-01")).unique())!;
    });
    expect(row.views).toBe(2);
    expect(row.sources).toEqual({ "proto__/link": 1, "set/link": 1 });
  });
});
