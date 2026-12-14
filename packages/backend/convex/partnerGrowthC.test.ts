import resendComponent from "@convex-dev/resend/test";
import { describe, expect, it } from "vitest";

import { seededBackend as seeded, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

/** Partner growth Part C (decided 2026-12-14): Kadao Trusted (G-08), partner traffic (G-09), "Did you stay?" (G-10). */

const TENANT = "bolinao";
const DAY = 86_400_000;

async function seededBackend() {
  const t = await seeded();
  resendComponent.register(t);
  return t;
}

async function kubo(t: TestBackend) {
  return await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!);
}

async function upload(t: TestBackend, profileId: NonNullable<Awaited<ReturnType<typeof kubo>>["ownerId"]>) {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob(["paper"], { type: "image/jpeg" }));
    await ctx.db.insert("mediaUploads", { storageId, profileId, purpose: "trust_paper", expiresAt: Date.now() + DAY });
    return storageId;
  });
}

const listed = async (t: TestBackend) =>
  (await t.query(api.restaurants.list, { tenantSlug: TENANT, paginationOpts: { numItems: 24, cursor: null } })).page.find((r) => r.name === "Kubo sa Dagat")!;

describe("G-08 Kadao Trusted", () => {
  it("is Trusted with 2 approved extra papers, recommended, and back to Verified when one is taken off", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const admin = await signInAs(t, "admin");
    const r = await kubo(t);
    const year = localDate(Date.now() + 365 * DAY);

    expect(await owner.query(api.trust.mine, {})).toMatchObject({ kind: "restaurant", verified: true, trusted: false, canUpload: true });
    await expect(owner.mutation(api.trust.submit, { paper: "dot_accreditation", fileId: await upload(t, r.ownerId!), expiresOn: year })).rejects.toThrow(/paper_not_for_partner/);
    const sanitary = await owner.mutation(api.trust.submit, { paper: "sanitary_permit", fileId: await upload(t, r.ownerId!), expiresOn: year });
    expect((await admin.query(api.trust.queue, {})).map((p) => p._id)).toEqual([sanitary]);
    await admin.mutation(api.trust.decide, { paperId: sanitary, accept: true });
    expect((await listed(t)).trusted).toBe(false);

    // The second paper, seen in person by the admin.
    const bir = await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "bir_2303", expiresOn: localDate(Date.now() + 200 * DAY) });
    expect(await owner.query(api.trust.mine, {})).toMatchObject({ trusted: true, trustedUntil: localDate(Date.now() + 200 * DAY) });
    expect((await listed(t)).trusted).toBe(true);
    expect(await t.query(api.trust.recommended, { tenantSlug: TENANT })).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "restaurant", id: r._id })]));

    await admin.mutation(api.trust.adminRemove, { paperId: bir });
    expect((await listed(t)).trusted).toBe(false);
    expect(await t.query(api.trust.recommended, { tenantSlug: TENANT })).toEqual([]);
  });

  it("never Trusted without Verified, and only admins check papers", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const owner = await signInAs(t, "restaurant");
    const r = await kubo(t);
    const year = localDate(Date.now() + 365 * DAY);
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "sanitary_permit", expiresOn: year });
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "fire_safety", expiresOn: year });
    await admin.mutation(api.restaurantPermits.record, { restaurantId: r._id, kind: null });
    expect((await listed(t)).trusted).toBe(false);
    await expect(owner.query(api.trust.queue, {})).rejects.toThrow();
    await expect(owner.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "dti_sec", expiresOn: year })).rejects.toThrow();
    await expect(admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "dti_sec", expiresOn: localDate(Date.now() + 7 * 365 * DAY) })).rejects.toThrow(/invalid_paper_expiry/);
  });

  it("reminds the owner 30 days before a paper expires, once", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const r = await kubo(t);
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "sanitary_permit", expiresOn: localDate(Date.now() + 30 * DAY) });
    expect(await t.mutation(internal.trust.remindExpiring, {})).toBe(1);
    expect(await t.mutation(internal.trust.remindExpiring, {})).toBe(0);
  });
});

describe("G-09 partner traffic", () => {
  it("shows partners their own numbers and sends one monthly report", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const r = await kubo(t);
    const today = localDate(Date.now());
    await t.mutation(api.listingLeads.track, { tenantSlug: TENANT, kind: "restaurant", listingId: r._id, event: "view", visitor: "dddddddddddddddddddd", via: "web", source: "facebook", medium: "social" });
    expect(await owner.query(api.traffic.mine, {})).toMatchObject({ kind: "restaurant", views: 1, visitors: 1, sources: [{ name: "facebook/social", views: 1 }] });
    expect(await (await signInAs(t, "tourist")).query(api.traffic.mine, {})).toBeNull();

    const month = today.slice(0, 7);
    expect(await t.mutation(internal.traffic.sendMonthly, { kind: "restaurant", listingId: r._id, month })).toBe(true);
    expect(await t.mutation(internal.traffic.sendMonthly, { kind: "restaurant", listingId: r._id, month }), "once a month").toBe(false);
    const notices = await owner.query(api.notifications.mine, {});
    expect(notices.some((n) => n.title.startsWith("Your Kadao numbers for"))).toBe(true);
    // A partner with no traffic gets nothing.
    const quiet = await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Bolinao Bay Pavilion")).first())!._id);
    expect(await t.mutation(internal.traffic.sendMonthly, { kind: "restaurant", listingId: quiet, month })).toBe(false);
  });
});

describe("G-10 Did you stay?", () => {
  async function freeResortInquiry(t: TestBackend, signedIn: boolean) {
    const resortId = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", TENANT)).unique())!;
      return await ctx.db.insert("resorts", { tenantId: tenant._id, ownerId: null, name: "Casa Free", description: "Huts", rating: 0, ratingCount: 0, permit: null });
    });
    const tourist = await signInAs(t, "tourist");
    const args = { tenantSlug: TENANT, kind: "resort" as const, listingId: resortId, name: "Ana", mobile: "09170000009", guests: 2, consent: true, dateFrom: localDate(Date.now() + DAY), dateTo: localDate(Date.now() + 3 * DAY) };
    await (signedIn ? tourist : t).mutation(api.listingInquiries.submit, args);
    const inquiry = await t.run(async (ctx) => (await ctx.db.query("listingInquiries").collect()).find((i) => i.listingId === resortId)!);
    return { tourist, inquiry, resortId };
  }

  it("asks the signed-in tourist the day after the dates; Yes marks it Booked, unconfirmed", async () => {
    const t = await seededBackend();
    const { tourist, inquiry, resortId } = await freeResortInquiry(t, true);
    expect(inquiry.followUpOn).toBe(localDate(Date.now() + 4 * DAY));
    expect(await t.mutation(internal.listingInquiries.askDidYouStay, {}), "not yet").toBe(0);
    await t.run((ctx) => ctx.db.patch("listingInquiries", inquiry._id, { followUpOn: localDate(Date.now()) }));
    expect(await t.mutation(internal.listingInquiries.askDidYouStay, {})).toBe(1);
    expect(await t.mutation(internal.listingInquiries.askDidYouStay, {}), "asked once").toBe(0);
    const notice = (await tourist.query(api.notifications.mine, {})).find((n) => n.stayCheck === inquiry._id)!;
    expect(notice.title).toBe("Did you stay at Casa Free?");
    expect(await tourist.query(api.listingInquiries.stayQuestion, { inquiryId: inquiry._id })).toMatchObject({ answer: null });

    await expect((await signInAs(t, "admin")).mutation(api.listingInquiries.answerStay, { inquiryId: inquiry._id, stayed: true })).rejects.toThrow(/inquiry_not_found/);
    await tourist.mutation(api.listingInquiries.answerStay, { inquiryId: inquiry._id, stayed: true });
    await expect(tourist.mutation(api.listingInquiries.answerStay, { inquiryId: inquiry._id, stayed: false })).rejects.toThrow(/already_answered/);
    const after = await t.run((ctx) => ctx.db.get("listingInquiries", inquiry._id));
    expect(after).toMatchObject({ status: "booked", touristSaid: "stayed", handledBy: null });
    const traffic = await t.run(async (ctx) => (await ctx.db.query("trafficDays").collect()).find((r) => r.listingId === resortId)!);
    expect(traffic).toMatchObject({ inquiries: 1, booked: 1 });
  });

  it("asks nobody for a guest's inquiry, or once an admin decided", async () => {
    const t = await seededBackend();
    const guest = await freeResortInquiry(t, false);
    expect(guest.inquiry.followUpOn).toBeUndefined();

    const t2 = await seededBackend();
    const { inquiry } = await freeResortInquiry(t2, true);
    await (await signInAs(t2, "admin")).mutation(api.listingInquiries.update, { inquiryId: inquiry._id, status: "no_booking" });
    await t2.run((ctx) => ctx.db.patch("listingInquiries", inquiry._id, { followUpOn: localDate(Date.now()) }));
    expect(await t2.mutation(internal.listingInquiries.askDidYouStay, {})).toBe(0);
  });
});

describe("Part C review fixes", () => {
  it("an older copy of a paper never cuts a longer one short", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const r = await kubo(t);
    const long = localDate(Date.now() + 300 * DAY);
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "sanitary_permit", expiresOn: long });
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "sanitary_permit", expiresOn: localDate(Date.now() + 20 * DAY) });
    const kept = await t.run(async (ctx) => (await ctx.db.query("partnerPapers").collect()).filter((p) => p.listingId === r._id));
    expect(kept.map((p) => p.expiresOn)).toEqual([long]);
  });

  it("does not recommend a partner whose account is suspended", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const r = await kubo(t);
    const year = localDate(Date.now() + 365 * DAY);
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "sanitary_permit", expiresOn: year });
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "fire_safety", expiresOn: year });
    expect(await t.query(api.trust.recommended, { tenantSlug: TENANT })).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch("profiles", r.ownerId!, { suspended: true }));
    expect(await t.query(api.trust.recommended, { tenantSlug: TENANT })).toEqual([]);
  });

  it("names the month in the report and fans out per town and kind", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const r = await kubo(t);
    await t.run(async (ctx) => ctx.db.insert("trafficDays", { tenantId: r.tenantId, day: "2026-11-05", kind: "restaurant", listingId: r._id, views: 4, visitors: 3, contacts: 0, sources: {}, inquiries: 1, booked: 0, bookedValue: 0, shares: 0, bookings: 2, bookingValue: 90_000 }));
    expect(await t.mutation(internal.traffic.sendMonthly, { kind: "restaurant", listingId: r._id, month: "2026-11" })).toBe(true);
    expect(await t.mutation(internal.traffic.sendMonthly, { kind: "restaurant", listingId: r._id, month: "2026-13" })).toBe(false);
    const notice = (await owner.query(api.notifications.mine, {})).find((n) => n.title === "Your Kadao numbers for November 2026");
    expect(notice?.body).toContain("3 people looked at Kubo sa Dagat");
    expect(await t.mutation(internal.traffic.monthlyReportsFor, { tenantId: r.tenantId, kind: "restaurant", month: "2026-11" })).toBeGreaterThan(0);
  });
});
