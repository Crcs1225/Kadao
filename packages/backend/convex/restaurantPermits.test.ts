import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

async function kubo(t: TestBackend) {
  return await t.run(async (ctx) => {
    const r = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!;
    const item = (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).first())!;
    return { r, item };
  });
}

async function upload(t: TestBackend, profileId: NonNullable<Awaited<ReturnType<typeof kubo>>["r"]["ownerId"]>, type = "image/jpeg") {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob(["permit"], { type }));
    await ctx.db.insert("mediaUploads", { storageId, profileId, purpose: "restaurant_permit", expiresAt: Date.now() + DAY });
    return storageId;
  });
}

describe("G-06 restaurant Verified badge", () => {
  it("TC-G-06-01: a barangay business clearance alone makes the restaurant Verified", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const { r } = await kubo(t);
    await admin.mutation(api.restaurantPermits.record, { restaurantId: r._id, kind: null });
    const pending = (await t.query(api.restaurants.list, { tenantSlug: "bolinao", paginationOpts: { numItems: 24, cursor: null } })).page.find((x) => x.name === "Kubo sa Dagat")!;
    expect(pending).toMatchObject({ verified: false });
    expect(pending.methods.length).toBeGreaterThan(0);

    await admin.mutation(api.restaurantPermits.record, { restaurantId: r._id, kind: "barangay_clearance", expiresOn: localDate(Date.now() + 90 * DAY) });
    const verified = (await t.query(api.restaurants.list, { tenantSlug: "bolinao", paginationOpts: { numItems: 24, cursor: null } })).page.find((x) => x.name === "Kubo sa Dagat")!;
    expect(verified.verified).toBe(true);
    expect(verified.methods.length).toBeGreaterThan(0);
  });

  it("TC-G-06-02: an expired paper takes the badge, not the online orders (decided 2026-12-17)", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const { r, item } = await kubo(t);
    await t.run((ctx) => ctx.db.patch("restaurants", r._id, { permit: { kind: "business_permit", expiresOn: localDate(Date.now() - DAY) } }));
    const order = { restaurantId: r._id, ...visit(2), pax: 1, note: "", items: [{ menuItemId: item._id, qty: 1 }], fulfillment: "pickup" as const };
    const orderId = await tourist.mutation(api.restaurantOrders.create, order);
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    expect((await t.run((ctx) => ctx.db.get("restaurantOrders", orderId)))!.status).not.toBe("pending_payment");

    // The daily reminder tells the owner once that the paper lapsed.
    expect(await t.mutation(internal.restaurantPermits.remindExpiring, {})).toBe(1);
    expect(await t.mutation(internal.restaurantPermits.remindExpiring, {})).toBe(0);
  });

  it("owner uploads, admin rejects with a note, then accepts the new upload", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const admin = await signInAs(t, "admin");
    const { r } = await kubo(t);
    const expiresOn = localDate(Date.now() + 365 * DAY);

    const bad = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "text/plain" })));
    await expect(owner.mutation(api.restaurantPermits.submit, { fileId: bad, kind: "business_permit", expiresOn })).rejects.toThrow(/invalid_permit_file/);
    const first = await upload(t, r.ownerId!);
    await expect(owner.mutation(api.restaurantPermits.submit, { fileId: first, kind: "business_permit", expiresOn: localDate(Date.now() - DAY) })).rejects.toThrow(/invalid_permit_expiry/);
    await owner.mutation(api.restaurantPermits.submit, { fileId: first, kind: "business_permit", expiresOn });
    expect(await admin.query(api.restaurantPermits.queue, {})).toEqual([expect.objectContaining({ restaurantId: r._id, kind: "business_permit", expiresOn })]);

    await expect(admin.mutation(api.restaurantPermits.decide, { restaurantId: r._id, accept: false })).rejects.toThrow(/invalid_reason/);
    await admin.mutation(api.restaurantPermits.decide, { restaurantId: r._id, accept: false, note: "The photo is blurry." });
    expect(await owner.query(api.restaurantPermits.mine, {})).toMatchObject({ upload: { status: "rejected", note: "The photo is blurry." } });
    await expect(admin.mutation(api.restaurantPermits.decide, { restaurantId: r._id, accept: true })).rejects.toThrow(/permit_not_waiting/);

    const second = await upload(t, r.ownerId!, "application/pdf");
    await owner.mutation(api.restaurantPermits.submit, { fileId: second, kind: "barangay_clearance", expiresOn });
    expect(await t.run(async (ctx) => await ctx.db.system.get("_storage", first)), "the replaced upload is deleted").toBeNull();
    await admin.mutation(api.restaurantPermits.decide, { restaurantId: r._id, accept: true });
    const mine = await owner.query(api.restaurantPermits.mine, {});
    expect(mine).toMatchObject({ permit: { kind: "barangay_clearance", expiresOn }, upload: null });
    expect(await admin.query(api.restaurantPermits.queue, {})).toEqual([]);
  });

  it("only admins check papers, and owners cannot upload another account's file", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const tourist = await signInAs(t, "tourist");
    const { r } = await kubo(t);
    await expect(owner.query(api.restaurantPermits.queue, {})).rejects.toThrow();
    await expect(tourist.mutation(api.restaurantPermits.record, { restaurantId: r._id, kind: null })).rejects.toThrow();
    const foreign = await t.run(async (ctx) => {
      const someone = (await ctx.db.query("profiles").filter((q) => q.neq(q.field("_id"), r.ownerId!)).first())!;
      const storageId = await ctx.storage.store(new Blob(["permit"], { type: "image/jpeg" }));
      await ctx.db.insert("mediaUploads", { storageId, profileId: someone._id, purpose: "restaurant_permit", expiresAt: Date.now() + DAY });
      return storageId;
    });
    await expect(owner.mutation(api.restaurantPermits.submit, { fileId: foreign, kind: "business_permit", expiresOn: localDate(Date.now() + 30 * DAY) })).rejects.toThrow(/upload_not_owned/);
  });
  it("refuses an upload that expired before the admin checked it, and an expiry years ahead", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const admin = await signInAs(t, "admin");
    const { r } = await kubo(t);
    const file = await upload(t, r.ownerId!);
    await expect(owner.mutation(api.restaurantPermits.submit, { fileId: file, kind: "business_permit", expiresOn: localDate(Date.now() + 5 * 365 * DAY) })).rejects.toThrow(/invalid_permit_expiry/);
    await owner.mutation(api.restaurantPermits.submit, { fileId: file, kind: "business_permit", expiresOn: localDate(Date.now() + 2 * DAY) });
    // Weeks pass before the admin opens it.
    await t.run(async (ctx) => {
      const doc = (await ctx.db.get("restaurants", r._id))!;
      await ctx.db.patch("restaurants", r._id, { permitUpload: { ...doc.permitUpload!, expiresOn: localDate(Date.now() - DAY) } });
    });
    await expect(admin.mutation(api.restaurantPermits.decide, { restaurantId: r._id, accept: true })).rejects.toThrow(/permit_upload_expired/);
  });

  it("recording a paper seen in person drops the file of the earlier one", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const admin = await signInAs(t, "admin");
    const { r } = await kubo(t);
    const file = await upload(t, r.ownerId!);
    await owner.mutation(api.restaurantPermits.submit, { fileId: file, kind: "business_permit", expiresOn: localDate(Date.now() + 30 * DAY) });
    await admin.mutation(api.restaurantPermits.decide, { restaurantId: r._id, accept: true });
    expect((await owner.query(api.restaurantPermits.mine, {})).fileUrl).not.toBeNull();
    await admin.mutation(api.restaurantPermits.record, { restaurantId: r._id, kind: "barangay_clearance", expiresOn: localDate(Date.now() + 200 * DAY) });
    expect(await owner.query(api.restaurantPermits.mine, {})).toMatchObject({ permit: { kind: "barangay_clearance" }, fileUrl: null });
    expect(await t.run((ctx) => ctx.db.system.get("_storage", file))).toBeNull();
  });

  it("an event deposit needs no paper on file (decided 2026-12-17)", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const venue = await signInAs(t, "venue");
    const pavilion = await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Bolinao Bay Pavilion")).first())!);
    await t.run((ctx) => ctx.db.patch("restaurants", pavilion._id, { permit: undefined }));
    const request = (guests: number) => tourist.mutation(api.restaurantEvents.request, { restaurantId: pavilion._id, ...visit(72), occasion: "Debut", message: "", guests });
    const first = await request(80);
    await venue.mutation(api.restaurantEvents.answer, { eventId: first, accept: true, reply: "Available.", deposit: 500_000 });
    await tourist.mutation(api.restaurantEvents.payDeposit, { eventId: first, method: "gcash" });
    expect((await t.run((ctx) => ctx.db.get("restaurantEvents", first)))!.chargeId).toBeTruthy();
  });
});
