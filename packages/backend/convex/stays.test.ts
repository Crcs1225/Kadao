import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { DAY_MS, localDate } from "./lib/time";

it("keeps a room closed when the overlapping closure follows 500 unrelated rows", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "resort");
  const tourist = await signInAs(t, "tourist");
  const today = localDate(Date.now());
  const tomorrow = localDate(Date.now() + DAY_MS);
  const nextWeek = localDate(Date.now() + 7 * DAY_MS);
  const { resort, rooms } = await owner.query(api.resorts.dashboard, { onDate: today });
  const roomId = rooms[0]!._id;
  const dates = { resortId: resort._id, roomId, checkIn: today, checkOut: tomorrow };
  const request = await tourist.mutation(api.resorts.request, dates);
  await t.run(async (ctx) => {
    const room = (await ctx.db.get("rooms", roomId))!;
    const fields = { tenantId: room.tenantId, resortId: room.resortId, roomId, units: room.units ?? 1, note: "" };
    for (let i = 0; i < 500; i++) {
      await ctx.db.insert("roomClosures", { ...fields, from: tomorrow, until: nextWeek });
    }
    await ctx.db.insert("roomClosures", { ...fields, from: today, until: localDate(Date.now() + 8 * DAY_MS) });
  });
  expect(await tourist.query(api.resorts.availability, dates)).toEqual([{ date: today, available: 0 }]);
  await expect(owner.mutation(api.resorts.respond, { resortBookingId: request, confirm: true })).rejects.toThrow(/stay_sold_out/);
});

it("uses one chosen promotion and prevents concurrent or legacy repeat redemptions", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "resort");
  const tourist = await signInAs(t, "tourist");
  const today = localDate(Date.now());
  const tomorrow = localDate(Date.now() + DAY_MS);
  const { resort, rooms } = await owner.query(api.resorts.dashboard, { onDate: today });
  const room = rooms[0]!;
  const dates = { resortId: resort._id, roomId: room._id, checkIn: today, checkOut: tomorrow };
  await owner.mutation(api.resorts.addPromo, { name: "Small discount", percent: 10, from: today, through: tomorrow });
  await owner.mutation(api.resorts.addPromo, { name: "Large discount", percent: 20, from: today, through: tomorrow });
  const listing = await tourist.query(api.resorts.get, { resortId: resort._id, onDate: today });
  const small = listing!.promos.find((promo) => promo.name === "Small discount")!.id;
  const large = listing!.promos.find((promo) => promo.name === "Large discount")!.id;

  expect(await tourist.query(api.resorts.quoteStay, { ...dates, promoId: null })).toMatchObject({ discount: 0, total: room.nightlyRate });
  const quote = await tourist.query(api.resorts.quoteStay, { ...dates, promoId: small });
  expect(quote).toMatchObject({ promoName: "Small discount", discount: Math.round(room.nightlyRate * 0.1) });
  const args = { ...dates, promoId: small, expectedTotal: quote!.total };
  const attempts = await Promise.allSettled([tourist.mutation(api.resorts.request, args), tourist.mutation(api.resorts.request, args)]);
  expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
  const rejected = attempts.find((attempt) => attempt.status === "rejected");
  expect(String(rejected?.reason)).toContain("stay_promotion_unavailable");
  expect(await tourist.query(api.resorts.get, { resortId: resort._id, onDate: today })).toMatchObject({
    promos: expect.arrayContaining([expect.objectContaining({ id: small, used: true }), expect.objectContaining({ id: large, used: false })]),
  });
  expect(await tourist.query(api.resorts.quoteStay, { ...dates, promoId: small })).toMatchObject({ promotionUnavailable: true });
  const second = await tourist.mutation(api.resorts.request, { ...dates, promoId: large });
  await t.run((ctx) => ctx.db.patch("resortBookings", second, { promoId: undefined }));
  expect(await tourist.query(api.resorts.quoteStay, { ...dates, promoId: large })).toMatchObject({ promotionUnavailable: true });
});

it("quotes a stay promotion, prevents double confirmation, and publishes a low review only after approval", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "resort");
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const today = localDate(Date.now());
  const tomorrow = localDate(Date.now() + DAY_MS);
  const { resort, rooms } = await owner.query(api.resorts.dashboard, { onDate: today });
  const room = rooms[0]!;
  const dates = { resortId: resort._id, roomId: room._id, checkIn: today, checkOut: tomorrow };

  await owner.mutation(api.resorts.addPromo, { name: "Midweek savings", percent: 20, from: today, through: today });
  const quote = await tourist.query(api.resorts.quoteStay, dates);
  expect(quote).toMatchObject({ available: true, promoName: "Midweek savings", total: Math.round(room.nightlyRate * 0.8) });
  await expect(tourist.mutation(api.resorts.request, { ...dates, guests: room.capacity + 1 })).rejects.toThrow("stay_guest_capacity");
  const first = await tourist.mutation(api.resorts.request, { ...dates, expectedTotal: quote!.total });
  const second = await tourist.mutation(api.resorts.request, dates);
  await owner.mutation(api.resorts.respond, { resortBookingId: first, confirm: true });
  await expect(owner.mutation(api.resorts.respond, { resortBookingId: second, confirm: true })).rejects.toThrow("stay_sold_out");
  expect(await tourist.query(api.resorts.availability, dates)).toEqual([{ date: today, available: 0 }]);

  const review = { stayId: first, rating: 1, comment: "The room was too noisy to sleep.", photos: [] };
  await expect(tourist.action(api.resorts.submitStayReview, review)).rejects.toThrow("stay_review_unavailable");
  await t.run((ctx) => ctx.db.patch("resortBookings", first, { checkIn: localDate(Date.now() - DAY_MS), checkOut: today }));
  await expect(tourist.action(api.resorts.submitStayReview, review)).rejects.toThrow("stay_review_unavailable");
  await t.run((ctx) => ctx.db.patch("resortBookings", first, { checkIn: localDate(Date.now() - 2 * DAY_MS), checkOut: localDate(Date.now() - DAY_MS) }));
  await expect(tourist.action(api.resorts.submitStayReview, review)).rejects.toThrow("stay_review_unavailable");
  await owner.mutation(api.resorts.completeStay, { resortBookingId: first });
  const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQ8QAAAAASUVORK5CYII="), (char) => char.charCodeAt(0));
  await tourist.action(api.resorts.submitStayReview, { ...review, photos: [{ bytes: png.buffer, mime: "image/png" }] });
  expect(await tourist.query(api.resorts.approvedReviews, { resortId: resort._id })).toEqual([]);
  const queue = await admin.query(api.resorts.reviewQueue, {});
  expect(queue[0]).toMatchObject({ rating: 1, comment: review.comment });
  expect(queue[0]!.photos).toHaveLength(1);
  await admin.mutation(api.resorts.moderateReview, { id: queue[0]!.id, approve: true });
  expect(await tourist.query(api.resorts.approvedReviews, { resortId: resort._id })).toMatchObject([{ rating: 1, comment: review.comment }]);

  await t.run(async (ctx) => {
    const original = await ctx.db.get("resortBookings", first);
    const { _id: _stayId, _creationTime: _createdAt, ...stay } = original!;
    for (let index = 0; index < 6; index++) {
      const stayId = await ctx.db.insert("resortBookings", stay);
      await ctx.db.insert("stayReviews", {
        tenantId: stay.tenantId, resortId: stay.resortId, stayId, authorId: stay.touristId!,
        rating: 3, comment: `Sample review ${index}`, photos: [], status: index < 5 ? "approved" : "pending",
      });
    }
  });
  const firstPage = await t.query(api.resorts.approvedReviewPage, {
    resortId: resort._id, paginationOpts: { numItems: 20, cursor: null },
  });
  expect(firstPage.page.map((item) => item.comment)).toEqual([4, 3, 2, 1, 0].map((index) => `Sample review ${index}`));
  const nextPage = await t.query(api.resorts.approvedReviewPage, {
    resortId: resort._id, paginationOpts: { numItems: 5, cursor: firstPage.continueCursor },
  });
  expect(nextPage.page.map((item) => item.comment)).toEqual([review.comment]);
  expect(nextPage.isDone).toBe(true);
});

it("ignores expired stay requests and preserves room commitments at high occupancy", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "resort");
  const tourist = await signInAs(t, "tourist");
  const today = localDate(Date.now());
  const day = (offset: number) => localDate(Date.now() + offset * DAY_MS);
  const { resort, rooms } = await owner.query(api.resorts.dashboard, { onDate: today });
  const room = rooms[0]!;
  const dates = { resortId: resort._id, roomId: room._id, checkIn: today, checkOut: day(1) };
  const roomFields = { roomId: room._id, name: room.name, description: room.description, nightlyRate: room.nightlyRate };
  const request = await tourist.mutation(api.resorts.request, dates);
  await t.run(async (ctx) => {
    const original = await ctx.db.get("resortBookings", request);
    const { _id, _creationTime, ...stay } = original!;
    await ctx.db.patch("resortBookings", request, { checkIn: day(-2), checkOut: day(-1) });
    for (let i = 0; i < 2; i++) {
      await ctx.db.insert("resortBookings", { ...stay, checkIn: day(-2), checkOut: day(-1) });
    }
  });
  await tourist.mutation(api.resorts.request, dates);
  await owner.mutation(api.resorts.saveRoom, { ...roomFields, units: 21, capacity: 3 });
  await t.run(async (ctx) => {
    const original = await ctx.db.get("resortBookings", request);
    const { _id, _creationTime, ...stay } = original!;
    for (let offset = 0; offset < 30; offset++) {
      for (let unit = 0; unit < 21; unit++) {
        await ctx.db.insert("resortBookings", {
          ...stay, checkIn: day(offset), checkOut: day(offset + 1), status: "confirmed", guests: 3,
        });
      }
    }
  });
  const days = await tourist.query(api.resorts.availability, { ...dates, checkOut: day(30) });
  expect(days).toHaveLength(30);
  expect(days.every(({ available }) => available === 0)).toBe(true);
  await expect(owner.mutation(api.resorts.saveRoom, { ...roomFields, units: 20, capacity: 3 })).rejects.toThrow("stay_room_units_reserved");
  await expect(owner.mutation(api.resorts.saveRoom, { ...roomFields, units: 21, capacity: 2 })).rejects.toThrow("stay_room_has_larger_groups");
  const first = await tourist.query(api.resorts.myStayPage, { paginationOpts: { numItems: 15, cursor: null } });
  const second = await tourist.query(api.resorts.myStayPage, { paginationOpts: { numItems: 15, cursor: first.continueCursor } });
  expect(second.page).toHaveLength(15);
  expect(second.page.some((stay) => first.page.some((item) => item._id === stay._id))).toBe(false);
});

it("records phone requests without a guest account and reserves inventory on confirmation", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "resort");
  const tourist = await signInAs(t, "tourist");
  const today = localDate(Date.now());
  const tomorrow = localDate(Date.now() + DAY_MS);
  const { resort, rooms } = await owner.query(api.resorts.dashboard, { onDate: today });
  const room = rooms[0]!;
  const args = { roomId: room._id, guestName: "Walk-in Guest", phone: "", checkIn: today, checkOut: tomorrow, guests: 1 };
  await expect(tourist.mutation(api.resorts.manualRequest, args)).rejects.toThrow();
  const id = await owner.mutation(api.resorts.manualRequest, args);
  const dashboard = await owner.query(api.resorts.dashboard, { onDate: today });
  expect(dashboard.requests.find((stay) => stay._id === id)).toMatchObject({ guestFirstName: "Walk-in Guest", guestPhone: null, isManual: true, status: "requested" });
  await owner.mutation(api.resorts.respond, { resortBookingId: id, confirm: true });
  expect(await tourist.query(api.resorts.availability, { resortId: resort._id, roomId: room._id, checkIn: today, checkOut: tomorrow })).toEqual([{ date: today, available: 0 }]);
  await expect(owner.mutation(api.resorts.manualRequest, args)).rejects.toThrow("stay_sold_out");
});

it("shares booking contact with the resort owner and validates social links", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "resort");
  const tourist = await signInAs(t, "tourist");
  const today = localDate(Date.now());
  const tomorrow = localDate(Date.now() + DAY_MS);
  const { resort, rooms } = await owner.query(api.resorts.dashboard, { onDate: today });
  const request = { resortId: resort._id, roomId: rooms[0]!._id, checkIn: today, checkOut: tomorrow };
  await expect(tourist.mutation(api.resorts.request, { ...request, contactFacebook: "https://facebook.com.evil.test/profile" })).rejects.toThrow("invalid_guest_contact");
  const id = await tourist.mutation(api.resorts.request, { ...request, contactPhone: "+63 917 123 4567", contactFacebook: "https://facebook.com/guest" });
  const dashboard = await owner.query(api.resorts.dashboard, { onDate: today });
  expect(dashboard.requests.find((stay) => stay._id === id)).toMatchObject({ guestPhone: "+63 917 123 4567", guestFacebook: "https://facebook.com/guest" });
});
