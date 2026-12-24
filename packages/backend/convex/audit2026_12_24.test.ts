import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DAY_MS, localDate } from "./lib/time";

/** Regressions from the audit of 2026-12-24 (docs/test-reports/2026-12-24-audit.md). */

afterEach(() => vi.useRealTimers());

const profileOf = (t: TestBackend, username: string) => t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!);
const noticesOf = (t: TestBackend, username: string) => t.run(async (ctx) => {
  const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!;
  return await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).collect();
});
const titlesOf = async (t: TestBackend, username: string) => (await noticesOf(t, username)).map((n) => n.title);

async function driverOf(t: TestBackend, username: string) {
  const p = await profileOf(t, username);
  return await t.run(async (ctx) => (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).unique())!);
}
const resortOf = async (t: TestBackend) => {
  const p = await profileOf(t, "resort");
  return await t.run(async (ctx) => (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!);
};
const restaurantOf = (t: TestBackend) => t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.and(q.neq(q.field("ownerId"), null), q.eq(q.field("status"), "approved"))).first())!);
const tomorrow = () => localDate(Date.now() + DAY_MS);
const nextYear = () => localDate(Date.now() + 300 * DAY_MS);

describe("a driver is told what Kadao decided", () => {
  it("approved, paused and not approved each send one notice", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const driver = await driverOf(t, "driver01");
    await t.run((ctx) => ctx.db.patch("drivers", driver._id, { status: "pending" }));
    const set = (status: "approved" | "suspended" | "rejected") => admin.mutation(api.adminDrivers.setDriverStatus, { driverId: driver._id, status });
    await set("approved");
    expect(await titlesOf(t, "driver01")).toContain("You are approved as a Kadao driver");
    await set("suspended");
    expect(await titlesOf(t, "driver01")).toContain("Your driver account is paused");
    await t.run((ctx) => ctx.db.patch("drivers", driver._id, { status: "pending" }));
    await set("rejected");
    expect(await titlesOf(t, "driver01")).toContain("Your driver application was not approved");
  });

  it("choosing the same status again changes nothing", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const driver = await driverOf(t, "driver01");
    await t.run((ctx) => ctx.db.patch("drivers", driver._id, { status: "approved" }));
    await admin.mutation(api.adminDrivers.setDriverStatus, { driverId: driver._id, status: "approved" });
    const logged = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((l) => l.action === "driver.set_status"));
    expect(logged).toEqual([]);
  });
});

describe("nobody decides about themselves", () => {
  const OWN = /own_record/;

  it("an admin who also drives cannot approve themselves or check their own papers", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    const driver = await driverOf(t, "driver01");
    await t.run((ctx) => ctx.db.patch("drivers", driver._id, { profileId: me._id, status: "pending" }));
    await expect(admin.mutation(api.adminDrivers.setDriverStatus, { driverId: driver._id, status: "approved" })).rejects.toThrow(OWN);
    await expect(admin.mutation(api.adminDrivers.setDriverPapers, { driverId: driver._id, licenseExpiresOn: nextYear(), registrationExpiresOn: nextYear() })).rejects.toThrow(OWN);
  });

  it("an admin who also guides cannot approve themselves", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    const guide = await t.run(async (ctx) => (await ctx.db.query("guides").first())!);
    await t.run((ctx) => ctx.db.patch("guides", guide._id, { profileId: me._id, status: "pending" }));
    await expect(admin.mutation(api.adminPartners.setGuideStatus, { guideId: guide._id, status: "approved" })).rejects.toThrow(OWN);
  });

  it("an admin cannot close a complaint about their own driving", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    const tourist = await profileOf(t, "tourist");
    const driver = await driverOf(t, "driver01");
    const reportId = await t.run(async (ctx) => {
      await ctx.db.patch("drivers", driver._id, { profileId: me._id });
      return await ctx.db.insert("reports", { tenantId: me.tenantId, bookingId: null, reporterId: tourist._id, driverId: driver._id, category: "unsafe_driving", serious: true, text: "Too fast", photoIds: [], status: "open" });
    });
    await expect(admin.mutation(api.adminReports.resolveReport, { reportId })).rejects.toThrow(OWN);
  });

  it("an admin who owns a stay cannot check its permit, papers or reviews", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    const tourist = await profileOf(t, "tourist");
    const resort = await resortOf(t);
    const { reviewId, fileId, paperId } = await t.run(async (ctx) => {
      const fileId = await ctx.storage.store(new Blob(["permit"], { type: "application/pdf" }));
      await ctx.db.patch("resorts", resort._id, { ownerId: me._id, permitUpload: { fileId, expiresOn: nextYear(), submittedAt: Date.now(), status: "submitted" } });
      const roomId = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id;
      const stayId = await ctx.db.insert("resortBookings", { tenantId: me.tenantId, resortId: resort._id, roomId, touristId: tourist._id, checkIn: "2026-12-01", checkOut: "2026-12-02", status: "confirmed", pickupBookingId: null } as never) as Id<"resortBookings">;
      const reviewId = await ctx.db.insert("stayReviews", { tenantId: me.tenantId, resortId: resort._id, stayId, authorId: tourist._id, rating: 1, comment: "Dirty", photos: [], status: "pending" });
      const paperId = await ctx.db.insert("partnerPapers", { tenantId: me.tenantId, kind: "resort", listingId: resort._id, paper: "bir_2303", expiresOn: nextYear(), status: "submitted", sentBy: me._id, sentAt: Date.now() });
      return { reviewId, fileId, paperId };
    });
    expect(fileId).toBeTruthy();
    await expect(admin.mutation(api.resortPermits.decide, { resortId: resort._id, accept: true })).rejects.toThrow(OWN);
    await expect(admin.mutation(api.adminPartners.setResortPermit, { resortId: resort._id, permit: { status: "on_file", expiresOn: nextYear() } })).rejects.toThrow(OWN);
    await expect(admin.mutation(api.resorts.moderateReview, { id: reviewId, approve: false, reason: "spam" })).rejects.toThrow(OWN);
    await expect(admin.mutation(api.trust.decide, { paperId, accept: true })).rejects.toThrow(OWN);
    await expect(admin.mutation(api.trust.record, { kind: "resort", listingId: resort._id, paper: "bir_2303", expiresOn: nextYear() })).rejects.toThrow(OWN);
  });

  it("an admin who owns a restaurant cannot approve it or put its paper on file", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    const r = await restaurantOf(t);
    await t.run((ctx) => ctx.db.patch("restaurants", r._id, { ownerId: me._id, status: "pending" }));
    await expect(admin.mutation(api.restaurants.setStatus, { restaurantId: r._id, status: "approved" })).rejects.toThrow(OWN);
    await expect(admin.mutation(api.restaurantPermits.record, { restaurantId: r._id, kind: "business_permit", expiresOn: nextYear() })).rejects.toThrow(OWN);
  });
});

describe("nobody books themselves (they would rate themselves afterwards)", () => {
  it("a guide, a stay and a restaurant refuse their own owner", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const me = await profileOf(t, "tourist");
    const resort = await resortOf(t);
    const r = await restaurantOf(t);
    const { guideId, roomId, itemId } = await t.run(async (ctx) => {
      const guide = (await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).first())!;
      await ctx.db.patch("guides", guide._id, { profileId: me._id });
      await ctx.db.patch("resorts", resort._id, { ownerId: me._id });
      await ctx.db.patch("restaurants", r._id, { ownerId: me._id, acceptsEvents: true, eventCapacity: 50 });
      return {
        guideId: guide._id,
        roomId: (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id,
        itemId: (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).first())!._id,
      };
    });
    const OWN = /own_listing/;
    await expect(tourist.mutation(api.guides.request, { guideId, date: tomorrow(), startTime: "09:00", groupSize: 2, request: { kind: "fullDay" }, note: "" })).rejects.toThrow(OWN);
    await expect(tourist.mutation(api.resorts.request, { resortId: resort._id, roomId, checkIn: tomorrow(), checkOut: localDate(Date.now() + 2 * DAY_MS) })).rejects.toThrow(OWN);
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId: r._id, date: tomorrow(), time: "12:00", pax: 1, note: "", items: [{ menuItemId: itemId, qty: 1 }] })).rejects.toThrow(OWN);
    await expect(tourist.mutation(api.restaurantEvents.request, { restaurantId: r._id, date: localDate(Date.now() + 10 * DAY_MS), time: "12:00", guests: 10, occasion: "Birthday", message: "" })).rejects.toThrow(OWN);
  });

  it("a driver is never offered the ride they booked themselves", async () => {
    const t = await seededBackend();
    const driver = await driverOf(t, "driver01");
    const p = await profileOf(t, "driver01");
    const offered = await t.run(async (ctx) => {
      for (const d of await ctx.db.query("drivers").collect()) if (d._id !== driver._id && d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
      await ctx.db.patch("drivers", driver._id, { status: "approved", vehicle: "tricycle" });
      await ctx.db.patch("profiles", p._id, { roles: ["driver", "tourist"], activeRole: "tourist", userId: null });
      return true;
    });
    expect(offered).toBe(true);
    const me = await signInAs(t, "driver01");
    const { DEFAULT_RATE_CARD } = await import("@kadao/core");
    const superAdmin = await signInAs(t, "superadmin");
    await superAdmin.mutation(api.rideRates.publish, { card: DEFAULT_RATE_CARD, expectedVersion: 0 });
    await t.run((ctx) => ctx.db.patch("profiles", p._id, { activeRole: "tourist", roles: ["driver", "tourist"], phone: "09171234567" }));
    const input = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
    const q = await me.query(api.rideRates.quote, { tenantSlug: "bolinao", ...input });
    if (!q || "unavailable" in q) throw new Error("no quote");
    const bookingId = await me.mutation(api.bookings.createCharter, { ...input, pickupAt: Date.now() + 5 * 3_600_000, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
    // They switch back to driving before paying from another device.
    await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "offering" }));
    await t.run((ctx) => ctx.db.patch("profiles", p._id, { activeRole: "driver" }));
    await t.run(async (ctx) => {
      const { offerNext } = await import("./lib/dispatch");
      await offerNext(ctx, bookingId);
    });
    const offers = await t.run((ctx) => ctx.db.query("offers").withIndex("by_bookingId", (x) => x.eq("bookingId", bookingId)).collect());
    expect(offers).toEqual([]);
  });
});

describe("work that waits for Kadao is announced", () => {
  it("the admins are told a stay review waits", async () => {
    const t = await seededBackend();
    await signInAs(t, "admin");
    const tourist = await signInAs(t, "tourist");
    const me = await profileOf(t, "tourist");
    const resort = await resortOf(t);
    const stayId = await t.run(async (ctx) => {
      const roomId = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id;
      return await ctx.db.insert("resortBookings", { tenantId: me.tenantId, resortId: resort._id, roomId, touristId: me._id, checkIn: "2026-12-01", checkOut: "2026-12-02", status: "confirmed", pickupBookingId: null, completedAt: Date.now(), checkedInAt: Date.now() } as never) as Id<"resortBookings">;
    });
    await tourist.mutation(internal.resorts.commitStayReview, { stayId, rating: 5, comment: "Lovely place by the sea", photos: [] });
    expect(await titlesOf(t, "admin")).toContain("Stay review to check");
  });

  it("the person who reported a chat is told when it is closed", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const tourist = await profileOf(t, "tourist");
    const reportId = await t.run(async (ctx) => {
      const resort = (await ctx.db.query("resorts").first())!;
      const stayId = await ctx.db.insert("resortBookings", { tenantId: tourist.tenantId, resortId: resort._id, roomId: null, touristId: tourist._id, checkIn: "2026-12-01", checkOut: "2026-12-02", status: "confirmed", pickupBookingId: null });
      return await ctx.db.insert("chatReports", { tenantId: tourist.tenantId, thread: { kind: "stay", id: stayId }, threadKey: "ride:x", reporterId: tourist._id, reason: "Rude", status: "open" });
    });
    await admin.mutation(api.chat.closeReport, { reportId, resolution: "We spoke to the driver." });
    expect(await titlesOf(t, "tourist")).toContain("Your chat report was reviewed");
  });
});

describe("permits and opening hours say what is true", () => {
  it("a stay's permit that expired while it waited cannot be accepted", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const resort = await resortOf(t);
    await t.run(async (ctx) => {
      const fileId = await ctx.storage.store(new Blob(["permit"], { type: "application/pdf" }));
      await ctx.db.patch("resorts", resort._id, { permitUpload: { fileId, expiresOn: localDate(Date.now() - DAY_MS), submittedAt: Date.now() - 5 * DAY_MS, status: "submitted" } });
    });
    await expect(admin.mutation(api.resortPermits.decide, { resortId: resort._id, accept: true })).rejects.toThrow(/permit_upload_expired/);
  });

  it("the permit reminder names the date in words", async () => {
    const t = await seededBackend();
    await signInAs(t, "resort");
    const resort = await resortOf(t);
    const day = localDate(Date.now() + 7 * DAY_MS);
    await t.run((ctx) => ctx.db.patch("resorts", resort._id, { permit: { status: "on_file", expiresOn: day }, permitNotice: undefined }));
    await t.mutation(internal.resortPermits.remindExpiring, {});
    const notice = (await noticesOf(t, "resort")).find((n) => n.title.startsWith("Business permit expires"))!;
    expect(notice.body).not.toContain(day);
  });

  it("the owner is told when staff put a permit on file or take it off", async () => {
    const t = await seededBackend();
    await signInAs(t, "resort");
    const admin = await signInAs(t, "admin");
    const resort = await resortOf(t);
    await admin.mutation(api.adminPartners.setResortPermit, { resortId: resort._id, permit: null });
    expect(await titlesOf(t, "resort")).toContain("Business permit taken off");
  });

  it("a staff edit cannot make the hours text disagree with the weekly hours", async () => {
    const t = await seededBackend();
    const superAdmin = await signInAs(t, "superadmin");
    const r = await restaurantOf(t);
    await t.run((ctx) => ctx.db.patch("restaurants", r._id, { hours: { open: "08:00", close: "20:00", closedDays: [] }, openingHours: "old" }));
    await superAdmin.mutation(api.listingAdmin.save, { kind: "restaurant", id: r._id, details: { name: r.name, description: r.description, cuisine: r.cuisine, address: r.address, openingHours: "Open 24 hours" } });
    const after = await t.run(async (ctx) => (await ctx.db.get("restaurants", r._id))!);
    expect(after.openingHours).not.toBe("Open 24 hours");
  });
});

describe("everything that waits for an admin is counted in one place", () => {
  it("counts new work, drops finished work and never counts another town", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    const tourist = await profileOf(t, "tourist");
    const resort = await resortOf(t);
    const onDate = localDate(Date.now());
    const counts = async () => (await admin.query(api.adminAnalytics.waiting, { onDate })).counts;
    const before = await counts();
    const driver = await driverOf(t, "driver01");
    const reviewId = await t.run(async (ctx) => {
      const other = await ctx.db.insert("tenants", { slug: "elsewhere", name: "Elsewhere", timezone: "Asia/Manila", emergencyNumbers: [] });
      const report = { bookingId: null, reporterId: tourist._id, driverId: driver._id, text: "x", photoIds: [], status: "open" as const };
      await ctx.db.insert("reports", { ...report, tenantId: me.tenantId, category: "unsafe_driving", serious: true });
      await ctx.db.insert("reports", { ...report, tenantId: me.tenantId, category: "overcharging", serious: false });
      await ctx.db.insert("reports", { ...report, tenantId: other, category: "unsafe_driving", serious: true });
      const fileId = await ctx.storage.store(new Blob(["permit"], { type: "application/pdf" }));
      await ctx.db.patch("resorts", resort._id, { permitUpload: { fileId, expiresOn: nextYear(), submittedAt: Date.now(), status: "submitted" } });
      const stayId = await ctx.db.insert("resortBookings", { tenantId: me.tenantId, resortId: resort._id, roomId: null, touristId: tourist._id, checkIn: "2026-12-01", checkOut: "2026-12-02", status: "cancelled", pickupBookingId: null });
      return await ctx.db.insert("stayReviews", { tenantId: me.tenantId, resortId: resort._id, stayId, authorId: tourist._id, rating: 5, comment: "Nice", photos: [], status: "pending" });
    });
    expect(await counts()).toEqual({ ...before, urgentReports: before.urgentReports + 1, disputes: before.disputes + 1, stayPermits: before.stayPermits + 1, stayReviews: before.stayReviews + 1 });
    await admin.mutation(api.resorts.moderateReview, { id: reviewId, approve: true });
    expect((await counts()).stayReviews).toBe(before.stayReviews);
  });

  it("is for admins only", async () => {
    const t = await seededBackend();
    for (const who of ["tourist", "lgu", "resort"]) {
      const client = await signInAs(t, who);
      await expect(client.query(api.adminAnalytics.waiting, { onDate: localDate(Date.now()) })).rejects.toThrow(/forbidden/);
    }
  });

  it("the permit queues find a waiting permit however many places the town has", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    await t.run(async (ctx) => {
      for (let i = 0; i < 301; i++) await ctx.db.insert("restaurants", { tenantId: me.tenantId, ownerId: null, name: `Place ${i}`, description: "", cuisine: "Filipino", address: "Bolinao", openingHours: "", phone: null, status: "approved", acceptsPreorders: false });
      const fileId = await ctx.storage.store(new Blob(["permit"], { type: "application/pdf" }));
      await ctx.db.insert("restaurants", { tenantId: me.tenantId, ownerId: null, name: "Last place", description: "", cuisine: "Filipino", address: "Bolinao", openingHours: "", phone: null, status: "approved", acceptsPreorders: false, permitUpload: { fileId, kind: "business_permit", expiresOn: nextYear(), submittedAt: Date.now(), status: "submitted" } });
    });
    expect((await admin.query(api.restaurantPermits.queue, {})).map((r) => r.name)).toContain("Last place");
  });
});
