import { expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api } from "./_generated/api";

it("publishes only moderated photos from completed rides to the booked place", async () => {
  const t = await seededBackend();
  const [tourist, admin] = await Promise.all([signUpTourist(t, "place.photo@example.com"), signInAs(t, "admin")]);
  const bookingId = await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const terminal = (await ctx.db.query("terminals").first())!;
    const passenger = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "place.photo@example.com")).unique())!;
    return ctx.db.insert("bookings", {
      tenantId: tenant._id, terminalId: terminal._id, touristId: passenger._id, driverId: null,
      kind: "ride", pickup: "Town center", destinationSlug: "patar", tourId: null, status: "accepted", tripCode: "PHOTO",
      quote: { fare: 5000, bookingFee: 1000, deposit: 0, total: 6000, driverShare: 5500, platformShare: 500, fareTableVersion: 1, settingsVersion: 1 },
    });
  });
  const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQ8QAAAAASUVORK5CYII="), (char) => char.charCodeAt(0));
  const upload = { bookingId, bytes: bytes.buffer, mime: "image/png" };
  const place = { tenantSlug: "bolinao", slug: "patar" };

  await expect(tourist.action(api.catalog.submitSpotPhoto, upload)).rejects.toThrow(/spot_photo_unavailable/);
  await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "completed" }));
  expect((await tourist.query(api.bookings.get, { bookingId })).spotPhoto).toMatchObject({ slug: "patar", status: null });
  await tourist.action(api.catalog.submitSpotPhoto, upload);
  await expect(tourist.action(api.catalog.submitSpotPhoto, upload)).rejects.toThrow(/spot_photo_already_submitted/);
  await expect(tourist.query(api.catalog.spotPhotoQueue, {})).rejects.toThrow(/forbidden/);
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toEqual([]);

  const [photo] = await admin.query(api.catalog.spotPhotoQueue, {});
  expect(photo?.spot).toBe("Patar Beach");
  await expect(tourist.mutation(api.catalog.moderateSpotPhoto, { id: photo!.id, approve: true })).rejects.toThrow(/forbidden/);
  await admin.mutation(api.catalog.moderateSpotPhoto, { id: photo!.id, approve: true });
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toHaveLength(1);
  expect((await tourist.query(api.catalog.spot, { ...place, slug: "falls" }))?.visitorPhotos).toEqual([]);

  await expect(admin.mutation(api.catalog.removeSpotPhoto, { bookingId })).rejects.toThrow();
  expect(await tourist.query(api.catalog.spot, { ...place, slug: "unknown" })).toBeNull();
  expect((await tourist.query(api.me.exportData, {})).visitorPhotos).toHaveLength(1);
  await tourist.mutation(api.catalog.removeSpotPhoto, { bookingId });
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toEqual([]);

  await tourist.action(api.catalog.submitSpotPhoto, upload);
  const [replacement] = await admin.query(api.catalog.spotPhotoQueue, {});
  await admin.mutation(api.catalog.moderateSpotPhoto, { id: replacement!.id, approve: true });
  const stored = (await t.run((ctx) => ctx.db.get("spotPhotos", replacement!.id)))!.photoId!;
  await expect(tourist.mutation(api.me.deleteAccount, { confirm: "DELETE" })).resolves.toBeNull();
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toEqual([]);
  expect(await t.run((ctx) => ctx.storage.getUrl(stored))).toBeNull();
});
