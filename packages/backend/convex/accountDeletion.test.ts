import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api } from "./_generated/api";

/** Account deletion (app store rules, Data Privacy Act): erase personal details, keep anonymised records. */
describe("account deletion", () => {
  it("erases the tourist's details and unlinks the sign-in; signing in again starts a new, empty account", async () => {
    const t = await seededBackend();
    const me = await signUpTourist(t, "delete.me@example.com");
    await me.mutation(api.me.updateDetails, { name: "Dana Cruz", phone: "09171234567", birthday: null, address: { street: "1 Rizal St", city: "Bolinao", province: "Pangasinan" }, emergencyContact: null });
    const before = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "delete.me@example.com")).unique()))!;
    await t.run((ctx) => ctx.db.insert("notifications", { tenantId: before.tenantId, profileId: before._id, type: "system", title: "Hi", body: "Welcome", bookingId: null, read: false }));
    expect(await me.query(api.me.deletionCheck, {})).toEqual({ blocker: null, credit: 0 });

    await expect(me.mutation(api.me.deleteAccount, { confirm: "DELETE" })).resolves.toBeNull();
    const after = (await t.run((ctx) => ctx.db.get("profiles", before._id)))!;
    expect(after).toMatchObject({ name: "Deleted account", phone: null, userId: null, suspended: true, username: `deleted:${before._id}` });
    expect(after.address).toBeUndefined();
    expect(after.deletedAt).toBeTypeOf("number");
    expect(await t.run((ctx) => ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", before._id)).collect())).toHaveLength(0);
    const log = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).map((x) => x.action));
    expect(log).toContain("account.deleted");

    // The same sign-in now gets a fresh tourist profile with none of the old details.
    const fresh = await me.mutation(api.me.ensureProfile, {});
    expect(fresh).not.toBe(before._id);
    expect(await me.query(api.me.details, {})).toMatchObject({ phone: null, address: null });
  });

  it("is refused for staff accounts, while credit is left and without the confirmation word", async () => {
    const t = await seededBackend();
    const driver = await signInAs(t, "driver01");
    expect((await driver.query(api.me.deletionCheck, {})).blocker).toBe("account_needs_staff");
    await expect(driver.mutation(api.me.deleteAccount, { confirm: "DELETE" })).rejects.toThrow(/account_needs_staff/);

    const me = await signUpTourist(t, "has.credit@example.com");
    const p = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "has.credit@example.com")).unique()))!;
    await t.run((ctx) => ctx.db.insert("ledgerEntries", { tenantId: p.tenantId, profileId: p._id, kind: "credit_cancellation", amount: 5000, ref: "ride", balanceAfter: 5000 }));
    expect(await me.query(api.me.deletionCheck, {})).toEqual({ blocker: "account_has_credit", credit: 5000 });
    await expect(me.mutation(api.me.deleteAccount, { confirm: "DELETE" })).rejects.toThrow(/account_has_credit/);
    // @ts-expect-error the confirmation word is required
    await expect(me.mutation(api.me.deleteAccount, { confirm: "yes" })).rejects.toThrow();
  });

  it("is not blocked by promo credit, which cannot be cashed out", async () => {
    const t = await seededBackend();
    const me = await signUpTourist(t, "has.promo@example.com");
    await (await signInAs(t, "admin")).mutation(api.refunds.issuePromoCredit, { account: "has.promo@example.com", amount: 5000, reason: "Welcome" });
    expect(await me.query(api.me.deletionCheck, {})).toEqual({ blocker: null, credit: 5000 });
    await me.mutation(api.me.deleteAccount, { confirm: "DELETE" });
  });
});

describe("download my data", () => {
  it("exports the person's own details and records, without internal fields", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const data = await tourist.query(api.me.exportData, {});
    expect(data.account).toMatchObject({ username: "tourist", roles: expect.arrayContaining(["tourist"]) });
    expect(Array.isArray(data.records.rides)).toBe(true);
    const text = JSON.stringify(data);
    expect(text).not.toMatch(/"touristId"|"tenantId"|"clerkTokenIdentifier"|"uploadBudget"/);
  });
});

/** A tourist with one record of the kinds the download used to miss. */
async function busyTourist(email: string) {
  const t = await seededBackend();
  const me = await signUpTourist(t, email);
  const ids = await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", email)).unique())!;
    const staff = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "admin")).unique())!;
    const base = { tenantId: p.tenantId };
    const resort = (await ctx.db.query("resorts").first())!;
    const stayId = await ctx.db.insert("resortBookings", { ...base, resortId: resort._id, roomId: null, touristId: p._id, checkIn: "2026-01-02", checkOut: "2026-01-03", status: "declined", pickupBookingId: null, contact: { phone: "09170000001" } });
    const photo = await ctx.storage.store(new Blob(["photo"]));
    const review = await ctx.db.insert("stayReviews", { ...base, resortId: resort._id, stayId, authorId: p._id, rating: 5, comment: "Lovely beach", photos: [photo], status: "approved" });
    const inquiry = await ctx.db.insert("listingInquiries", {
      ...base, kind: "resort", listingId: "x", listingName: "Sea Inn", name: "Dana Cruz", mobile: "09170000001", dateFrom: null, dateTo: null, time: null, guests: 2, message: "Is there parking?",
      status: "new", sentBy: null, inSummary: false, nights: null, amount: null, note: "Staff: called twice", source: null, medium: null, handledBy: staff._id, handledAt: null, day: "2026-12-25", at: 1, profileId: p._id,
    });
    await ctx.db.insert("chatMessages", { ...base, threadKey: `stay:${stayId}`, senderId: p._id, body: "We arrive at noon" });
    await ctx.db.insert("chatMessages", { ...base, threadKey: `stay:${stayId}`, senderId: staff._id, body: "The gate code is 4411" });
    await ctx.db.insert("stayRefundRequests", { ...base, stayId, resortId: resort._id, touristId: p._id, reason: "Storm", status: "approved", decidedBy: staff._id });
    await ctx.db.insert("refundRequests", { ...base, profileId: p._id, amount: 5000, reason: "Trip cancelled", payout: { method: "gcash", accountName: "Dana Cruz", accountNumber: "09170000001" }, status: "sent", source: "customer", flagged: false, decidedBy: staff._id });
    const driver = (await ctx.db.query("drivers").first())!;
    await ctx.db.insert("reports", { ...base, bookingId: null, reporterId: p._id, driverId: driver._id, category: "other", serious: false, text: "Late pickup", photoIds: [], status: "resolved", confirmed: true });
    const restaurant = (await ctx.db.query("restaurants").first())!;
    await ctx.db.insert("restaurantOrders", {
      ...base, restaurantId: restaurant._id, touristId: p._id, date: "2026-12-26", time: "12:00", pax: 2, note: "", items: [], quote: { itemsTotal: 0, bookingFee: 0, total: 0 }, status: "served", code: "K-ORDER", phaseAt: { confirmed: 1234 },
    });
    return { profile: p._id, staff: staff._id, photo, review, inquiry, stayId };
  });
  return { t, me, ids };
}

describe("a person's records", () => {
  it("the download has what they wrote and records about them, and nothing of other people", async () => {
    const { me, ids } = await busyTourist("all.data@example.com");
    const { records } = await me.query(api.me.exportData, {});
    expect(records.stayReviews).toMatchObject([{ comment: "Lovely beach", photoCount: 1 }]);
    expect(records.inquiries).toMatchObject([{ message: "Is there parking?" }]);
    expect(records.chatMessagesSent).toMatchObject([{ body: "We arrive at noon" }]);
    expect(records.stayRefundRequests).toMatchObject([{ reason: "Storm" }]);
    expect(records.cashOuts).toMatchObject([{ payout: { accountNumber: "••••0001" } }]);
    // A staff finding stays out; an order's own times are in.
    expect(records.tripReports).toMatchObject([{ text: "Late pickup" }]);
    expect(records.tripReports![0]).not.toHaveProperty("confirmed");
    expect(records.restaurantOrders).toMatchObject([{ phaseAt: { confirmed: 1234 } }]);
    const text = JSON.stringify(records);
    expect(text).not.toContain(ids.staff);
    expect(text).not.toContain(ids.photo);
    expect(text).not.toMatch(/gate code|called twice|qrSecret|"flagged"/);
  });

  it("a driver's download has their papers, trips, pay and ratings, without the customers", async () => {
    const t = await seededBackend();
    const driver = await signInAs(t, "driver01");
    const ids = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique())!;
      const d = (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).unique())!;
      const customer = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
      const staff = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "admin")).unique())!;
      const terminal = (await ctx.db.query("terminals").first())!;
      await ctx.db.patch("drivers", d._id, { licenseNo: "N01-23-456789", papers: { licenseExpiresOn: "2027-01-01", registrationExpiresOn: "2027-01-01", checkedBy: staff._id, checkedAt: 1 } });
      const bookingId = await ctx.db.insert("bookings", {
        tenantId: p.tenantId, touristId: customer._id, terminalId: terminal._id, kind: "ride", status: "completed", pickup: "12 Secret St", destinationSlug: "patar", tourId: null,
        quote: { fare: 5000, bookingFee: 1000, deposit: 0, total: 6000, driverShare: 5500, platformShare: 500, fareTableVersion: 1, settingsVersion: 1 },
        driverId: d._id, tripCode: "K-TEST", pickupLocation: { lat: 16.123, lng: 119.456 },
      });
      await ctx.db.insert("reviews", { tenantId: p.tenantId, bookingId, touristId: customer._id, driverId: d._id, rating: 5, comment: "Kind driver" });
      await ctx.db.insert("driverSettlements", { tenantId: p.tenantId, driverId: d._id, amount: 5500, trips: 1, method: "gcash", reference: "PAY1", sentBy: staff._id, account: { method: "gcash", accountName: "Ricardo", accountNumber: "09170009999" } });
      return { customer: customer._id, staff: staff._id };
    });
    const { records } = await driver.query(api.me.exportData, {});
    expect(records.driverProfile).toMatchObject([{ licenseNo: "N01-23-456789", papers: { licenseExpiresOn: "2027-01-01" } }]);
    expect(records.tripsDriven).toMatchObject([{ status: "completed", destinationSlug: "patar", driverShare: 5500 }]);
    expect(records.driverRatings).toMatchObject([{ rating: 5, comment: "Kind driver" }]);
    expect(records.driverPayouts).toMatchObject([{ amount: 5500, account: { accountNumber: "••••9999" } }]);
    const text = JSON.stringify(records);
    expect(text).not.toContain(ids.customer);
    expect(text).not.toContain(ids.staff);
    expect(text).not.toMatch(/Secret St|16\.123|K-TEST/);
  });

  it("an owner's download has their place, and only theirs", async () => {
    const t = await seededBackend();
    const { records } = await (await signInAs(t, "resort")).query(api.me.exportData, {});
    expect(records.resorts!.length).toBeGreaterThan(0);
    expect(records.driverProfile).toEqual([]);
    expect(records.restaurants).toEqual([]);
  });

  it("an owner's download has their work, without the customers", async () => {
    const t = await seededBackend();
    const customerId = await t.run(async (ctx) => {
      const by = (username: string) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique();
      const customer = (await by("tourist"))!;
      const resort = (await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", customer.tenantId)).collect()).find((r) => r.ownerId)!;
      const owner = (await by("resort"))!;
      await ctx.db.patch("resorts", resort._id, { ownerId: owner._id });
      const stayId = await ctx.db.insert("resortBookings", {
        tenantId: customer.tenantId, resortId: resort._id, roomId: null, touristId: customer._id, checkIn: "2027-01-02", checkOut: "2027-01-03", status: "declined", pickupBookingId: null,
        contact: { phone: "09170000001" }, message: "Secret honeymoon", reply: "Sorry, we are full",
      });
      const base = { tenantId: customer.tenantId, resortId: resort._id, stayId, authorId: customer._id, photos: [] };
      await ctx.db.insert("stayReviews", { ...base, rating: 4, comment: "Clean rooms", reply: "Thank you", status: "approved" });
      await ctx.db.insert("stayReviews", { ...base, rating: 1, comment: "Not public yet", status: "pending" });
      return customer._id;
    });
    const { records } = await (await signInAs(t, "resort")).query(api.me.exportData, {});
    expect(records.staysHosted).toEqual(expect.arrayContaining([expect.objectContaining({ checkIn: "2027-01-02", reply: "Sorry, we are full" })]));
    expect(records.placeRatings).toEqual(expect.arrayContaining([expect.objectContaining({ comment: "Clean rooms", reply: "Thank you" })]));
    const text = JSON.stringify([records.staysHosted, records.placeRatings]);
    expect(text).not.toContain(customerId);
    expect(text).not.toMatch(/honeymoon|09170000001|Not public yet/);
  });

  it("someone who no longer drives or guides: their papers and profile go with the account", async () => {
    const t = await seededBackend();
    const ids = await t.run(async (ctx) => {
      const by = (username: string) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique();
      const [driverMe, guideMe, staff] = [(await by("driver01"))!, (await by("guide01"))!, (await by("admin"))!];
      // Staff took the role away (adminUsers.setRoles).
      for (const p of [driverMe, guideMe]) await ctx.db.patch("profiles", p._id, { roles: ["tourist"], activeRole: "tourist" });
      const d = (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", driverMe._id)).unique())!;
      const g = (await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", guideMe._id)).unique())!;
      const photoId = await ctx.storage.store(new Blob(["face"]));
      await ctx.db.patch("drivers", d._id, { photoId, licenseNo: "N01-23-456789", registrationNo: "CR-1", papers: { licenseExpiresOn: "2027-01-01", registrationExpiresOn: "2027-01-01", checkedBy: staff._id, checkedAt: 1 } });
      await ctx.db.patch("guides", g._id, { certificate: { number: "LGU-77", expiresOn: "2027-01-01" } });
      return { driver: d._id, guide: g._id, photoId };
    });
    for (const username of ["driver01", "guide01"]) await (await signInAs(t, username)).mutation(api.me.deleteAccount, { confirm: "DELETE" });
    await t.run(async (ctx) => {
      const driver = (await ctx.db.get("drivers", ids.driver))!;
      expect(driver).toMatchObject({ status: "suspended", plate: "", vehicleDescription: "Tricycle" });
      expect([driver.licenseNo, driver.registrationNo, driver.papers, driver.photoId]).toEqual([undefined, undefined, undefined, undefined]);
      expect(await ctx.db.system.get("_storage", ids.photoId)).toBeNull();
      expect(await ctx.db.get("guides", ids.guide)).toMatchObject({ status: "suspended", visible: false, bio: "", specialties: [], certificate: null });
    });
  });

  it("deletion removes inquiries and review photos, and keeps the review's words", async () => {
    const { t, me, ids } = await busyTourist("erase.me@example.com");
    await me.mutation(api.me.deleteAccount, { confirm: "DELETE" });
    await t.run(async (ctx) => {
      expect(await ctx.db.get("listingInquiries", ids.inquiry)).toBeNull();
      expect(await ctx.db.get("stayReviews", ids.review)).toMatchObject({ comment: "Lovely beach", rating: 5, photos: [] });
      expect(await ctx.db.system.get("_storage", ids.photo)).toBeNull();
      expect((await ctx.db.get("resortBookings", ids.stayId))?.contact).toBeUndefined();
    });
  });
});
