import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

const DAY = 24 * 60 * 60 * 1000;
const day = (n: number) => localDate(Date.now() + n * DAY);

afterEach(() => vi.useRealTimers());

async function ownerSetup(t: TestBackend) {
  const owner = await signInAs(t, "resort");
  const { resortId, roomId, units } = await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
    const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
    const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
    return { resortId: resort._id, roomId: room._id, units: room.units ?? 1 };
  });
  return { owner, resortId, roomId, units };
}

describe("resort availability calendar", () => {
  it("shows booked, closed and free units, and closed nights cannot be booked", async () => {
    const t = await seededBackend();
    const { owner, resortId, roomId, units } = await ownerSetup(t);
    const tourist = await signInAs(t, "tourist");
    // Book one unit for nights +10 and +11.
    const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: day(10), checkOut: day(12) });
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });

    // Cannot close more units than are free, nor dates in the past.
    await expect(owner.mutation(api.resortCalendar.close, { roomId, from: day(10), until: day(12), units, note: "" })).rejects.toThrow(/units_booked/);
    await expect(owner.mutation(api.resortCalendar.close, { roomId, from: day(-2), until: day(1), units: 1, note: "" })).rejects.toThrow(/invalid_dates/);
    // Close every unit on nights +20 to +22.
    const closureId = await owner.mutation(api.resortCalendar.close, { roomId, from: day(20), until: day(23), units, note: "Repainting" });

    const cal = await owner.query(api.resortCalendar.month, { from: day(9), until: day(24) });
    const room = cal.find((r) => r._id === roomId)!;
    expect(room.days.find((d) => d.date === day(10))).toMatchObject({ booked: 1, closed: 0, available: units - 1 });
    expect(room.days.find((d) => d.date === day(21))).toMatchObject({ booked: 0, closed: units, available: 0 });
    expect(room.closures).toEqual([expect.objectContaining({ _id: closureId, note: "Repainting" })]);

    // Tourists cannot book closed nights; once reopened they can.
    await expect(tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: day(21), checkOut: day(22) })).rejects.toThrow();
    expect((await t.query(api.resorts.availability, { resortId, roomId, checkIn: day(21), checkOut: day(22) }))[0]).toEqual({ date: day(21), available: 0 });
    await owner.mutation(api.resortCalendar.reopen, { closureId });
    await expect(tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: day(21), checkOut: day(22) })).resolves.toBeTruthy();
  });

  it("only the owner sees and changes their calendar", async () => {
    const t = await seededBackend();
    const { roomId } = await ownerSetup(t);
    const stranger = await signUpTourist(t, "someone@example.com");
    await expect(stranger.query(api.resortCalendar.month, { from: day(1), until: day(8) })).rejects.toThrow();
    await expect(stranger.mutation(api.resortCalendar.close, { roomId, from: day(1), until: day(2), units: 1, note: "" })).rejects.toThrow();
  });
});

describe("resort permit upload and reminders (P1-13)", () => {
  it("the owner uploads, the admin accepts: on file and verified; reminders at 30, 7 and 1 days, then expired", async () => {
    const t = await seededBackend();
    const { owner, resortId } = await ownerSetup(t);
    const admin = await signInAs(t, "admin");
    const fileId = await owner.action(api.media.upload, { purpose: "resort_permit", mime: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4 permit").buffer });
    await expect(owner.mutation(api.resortPermits.submit, { fileId, expiresOn: day(-1) })).rejects.toThrow(/invalid_permit_expiry/);
    await expect(owner.mutation(api.resortPermits.submit, { fileId, expiresOn: day(4 * 366) })).rejects.toThrow(/invalid_permit_expiry/);
    const expiresOn = day(40);
    await owner.mutation(api.resortPermits.submit, { fileId, expiresOn });
    expect((await owner.query(api.resortPermits.mine, {})).upload).toMatchObject({ status: "submitted", expiresOn });
    const queue = await admin.query(api.resortPermits.queue, {});
    expect(queue).toEqual([expect.objectContaining({ resortId, expiresOn })]);
    await expect(owner.mutation(api.resortPermits.decide, { resortId, accept: true })).rejects.toThrow();

    await admin.mutation(api.resortPermits.decide, { resortId, accept: true });
    const mine = await owner.query(api.resortPermits.mine, {});
    expect(mine).toMatchObject({ permit: { status: "on_file", expiresOn }, upload: null });
    expect(mine.fileUrl).toBeTruthy();

    const titles = async () => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    const runOn = async (daysAhead: number) => {
      vi.useFakeTimers({ now: Date.now() + daysAhead * DAY, toFake: ["Date"] });
      const sent = await t.mutation(internal.resortPermits.remindExpiring, {});
      vi.useRealTimers();
      return sent;
    };
    expect(await runOn(10)).toBeGreaterThanOrEqual(1); // 30 days left
    expect(await titles()).toContain("Business permit expires in 30 days");
    expect(await runOn(41)).toBeGreaterThanOrEqual(1);
    expect(await titles()).toContain("Business permit expired");
    // The admins are told too, as for restaurants.
    expect((await titles()).some((title) => title.startsWith("Business permit expired: "))).toBe(true);
    // The same notice is not sent twice.
    const before = (await titles()).length;
    await runOn(41);
    expect((await titles()).length).toBe(before);

    // 60 days after the date the file is deleted; the date stays on record.
    const listing = () => t.run(async (ctx) => (await ctx.db.get("resorts", resortId))!);
    const fileOnRecord = (await listing()).permitFileId!;
    await runOn(100);
    expect((await listing()).permitFileId).toBe(fileOnRecord);
    await runOn(101);
    expect(await listing()).toMatchObject({ permit: { status: "on_file", expiresOn } });
    expect((await listing()).permitFileId).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.system.get("_storage", fileOnRecord))).toBeNull();
  });

  it("an admin who records another permit drops the old file; saving the same one keeps it", async () => {
    const t = await seededBackend();
    const { resortId } = await ownerSetup(t);
    const admin = await signInAs(t, "admin");
    const permitFileId = await t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(["permit"], { type: "image/jpeg" }));
      await ctx.db.patch("resorts", resortId, { permit: { status: "on_file", expiresOn: day(100) }, permitFileId: id });
      return id;
    });
    const stored = () => t.run((ctx) => ctx.db.system.get("_storage", permitFileId));
    for (const expiresOn of [null, day(4 * 366)]) await expect(admin.mutation(api.adminPartners.setResortPermit, { resortId, permit: { status: "on_file", expiresOn } })).rejects.toThrow(/invalid_permit_expiry/);
    await admin.mutation(api.adminPartners.setResortPermit, { resortId, permit: { status: "on_file", expiresOn: day(100) } });
    expect(await stored()).not.toBeNull();
    await admin.mutation(api.adminPartners.setResortPermit, { resortId, permit: { status: "on_file", expiresOn: day(400) } });
    expect(await stored()).toBeNull();
    expect((await t.run((ctx) => ctx.db.get("resorts", resortId)))!.permitFileId).toBeUndefined();
  });

  it("a rejected upload tells the owner why", async () => {
    const t = await seededBackend();
    const { owner, resortId } = await ownerSetup(t);
    const admin = await signInAs(t, "admin");
    const fileId = await owner.action(api.media.upload, { purpose: "resort_permit", mime: "image/jpeg", bytes: Uint8Array.of(255, 216, 255).buffer });
    await owner.mutation(api.resortPermits.submit, { fileId, expiresOn: day(200) });
    await expect(admin.mutation(api.resortPermits.decide, { resortId, accept: false })).rejects.toThrow(/invalid_reason/);
    await admin.mutation(api.resortPermits.decide, { resortId, accept: false, note: "The photo is blurry." });
    expect((await owner.query(api.resortPermits.mine, {})).upload).toMatchObject({ status: "rejected", note: "The photo is blurry." });
    // A text file is not a permit.
    const textId = await t.run(async (ctx) => ctx.storage.store(new Blob(["hello"], { type: "text/plain" })));
    await expect(owner.mutation(api.resortPermits.submit, { fileId: textId, expiresOn: day(200) })).rejects.toThrow(/invalid_permit_file/);
  });
});

describe("replies to guest reviews", () => {
  it("the owner answers a published review; the reply shows publicly and can be removed", async () => {
    const t = await seededBackend();
    const { owner, resortId, roomId } = await ownerSetup(t);
    const guest = await signInAs(t, "tourist");
    const stayId = await guest.mutation(api.resorts.request, { resortId, roomId, checkIn: day(3), checkOut: day(4) });
    const reviewId = await t.run(async (ctx) => {
      const stay = (await ctx.db.get("resortBookings", stayId))!;
      return await ctx.db.insert("stayReviews", { tenantId: stay.tenantId, resortId, stayId, authorId: stay.touristId!, rating: 4, comment: "Lovely view, slow wifi.", photos: [], status: "approved" });
    });
    const page = await owner.query(api.resortReviews.mine, { paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page.find((r) => r.id === reviewId)).toMatchObject({ reply: null });
    await expect(owner.mutation(api.resortReviews.reply, { reviewId, reply: "x".repeat(601) })).rejects.toThrow(/invalid_reply/);
    await owner.mutation(api.resortReviews.reply, { reviewId, reply: "Thank you! We upgraded the wifi." });
    expect((await t.query(api.resorts.approvedReviews, { resortId })).find((r) => r.id === reviewId)).toMatchObject({ reply: "Thank you! We upgraded the wifi." });
    await owner.mutation(api.resortReviews.reply, { reviewId, reply: "" });
    expect((await t.query(api.resorts.approvedReviews, { resortId })).find((r) => r.id === reviewId)).toMatchObject({ reply: null });
    // Another place's owner cannot answer it.
    await expect(guest.mutation(api.resortReviews.reply, { reviewId, reply: "Not mine" })).rejects.toThrow();
  });
});

it("keeps resort payout details owner-only and validates account numbers", async () => {
  const t = await seededBackend();
  const { owner } = await ownerSetup(t);
  const tourist = await signInAs(t, "tourist");
  await expect(tourist.mutation(api.resorts.setPayoutAccount, { method: "gcash", accountName: "Owner", accountNumber: "09171234567" })).rejects.toThrow();
  await expect(owner.mutation(api.resorts.setPayoutAccount, { method: "gcash", accountName: "Owner", accountNumber: "bad" })).rejects.toThrow("invalid_payout");
  await owner.mutation(api.resorts.setPayoutAccount, { method: "gcash", accountName: "Owner", accountNumber: "09171234567" });
  const dashboard = await owner.query(api.resorts.dashboard, { onDate: day(0) });
  expect(dashboard.resort.payoutAccount).toMatchObject({ method: "gcash", accountName: "Owner", accountNumber: "09171234567" });
  const listing = await tourist.query(api.resorts.get, { resortId: dashboard.resort._id, onDate: day(0) });
  expect(listing).not.toHaveProperty("payoutAccount");
});

it("reports completed stay value and guest arrivals only to the resort owner", async () => {
  const t = await seededBackend();
  const { owner, resortId, roomId } = await ownerSetup(t);
  const tourist = await signInAs(t, "tourist");
  const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: day(0), checkOut: day(1), guests: 2 });
  await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
  const before = await owner.query(api.businessDashboard.resortReports, { today: day(0) });
  expect(before?.totals.monthGuests).toBe(2);
  expect(before?.totals.monthValue).toBe(0);
  await t.run((ctx) => ctx.db.patch("resortBookings", stayId, { completedAt: Date.now() }));
  const after = await owner.query(api.businessDashboard.resortReports, { today: day(0) });
  expect(after?.totals.monthValue).toBeGreaterThan(0);
  await expect(tourist.query(api.businessDashboard.resortReports, { today: day(0) })).rejects.toThrow();
});
