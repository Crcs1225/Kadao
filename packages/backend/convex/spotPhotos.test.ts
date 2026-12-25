import { Buffer } from "node:buffer";
import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api } from "./_generated/api";

afterEach(() => vi.unstubAllEnvs());

it("publishes only moderated photos from completed rides to the booked place", async () => {
  vi.stubEnv("MEDIA_URL_SECRET", "x".repeat(40));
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
  const source = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } })
    .jpeg().withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "16/1 24/1 0/1" } }).toBuffer();
  expect((await sharp(source).metadata()).exif).toBeDefined();
  const upload = { bookingId, bytes: Uint8Array.from(source).buffer, mime: "image/jpeg" };
  const queue = { status: "pending" as const, paginationOpts: { cursor: null, numItems: 24 } };
  const place = { tenantSlug: "bolinao", slug: "patar" };

  await expect(tourist.action(api.catalog.submitSpotPhoto, upload)).rejects.toThrow(/spot_photo_unavailable/);
  await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "completed" }));
  expect((await tourist.query(api.bookings.get, { bookingId })).spotPhoto).toMatchObject({ slug: "patar", status: null });
  await tourist.action(api.catalog.submitSpotPhoto, upload);
  await expect(tourist.action(api.catalog.submitSpotPhoto, upload)).rejects.toThrow(/spot_photo_already_submitted/);
  await expect(tourist.query(api.catalog.spotPhotoQueue, queue)).rejects.toThrow(/forbidden/);
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toEqual([]);

  const [photo] = (await admin.query(api.catalog.spotPhotoQueue, queue)).page;
  expect(photo?.spot).toBe("Patar Beach");
  const preview = new URL(photo!.url!);
  expect(preview.pathname).toBe("/private-media");
  const sanitized = await t.fetch(preview.pathname + preview.search);
  expect(sanitized.status).toBe(200);
  const metadata = await sharp(Buffer.from(await sanitized.arrayBuffer())).metadata();
  expect(metadata.format).toBe("webp");
  expect(metadata.exif).toBeUndefined();
  await expect(tourist.mutation(api.catalog.moderateSpotPhoto, { id: photo!.id, approve: true })).rejects.toThrow(/forbidden/);
  await admin.mutation(api.catalog.moderateSpotPhoto, { id: photo!.id, approve: true });
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toHaveLength(1);
  expect((await tourist.query(api.catalog.spot, { ...place, slug: "falls" }))?.visitorPhotos).toEqual([]);

  await expect(admin.mutation(api.catalog.removeSpotPhoto, { bookingId })).rejects.toThrow();
  expect(await tourist.query(api.catalog.spot, { ...place, slug: "unknown" })).toBeNull();
  expect((await tourist.query(api.me.exportData, {})).records.visitorPhotos).toHaveLength(1);
  const [published] = (await admin.query(api.catalog.spotPhotoQueue, { ...queue, status: "approved" })).page;
  expect(published?.id).toBe(photo!.id);
  await admin.mutation(api.catalog.moderateSpotPhoto, { id: published!.id, approve: false });
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toEqual([]);
  expect((await t.fetch(preview.pathname + preview.search)).status).toBe(404);
  await tourist.mutation(api.catalog.removeSpotPhoto, { bookingId });
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toEqual([]);

  await tourist.action(api.catalog.submitSpotPhoto, upload);
  const [replacement] = (await admin.query(api.catalog.spotPhotoQueue, queue)).page;
  await admin.mutation(api.catalog.moderateSpotPhoto, { id: replacement!.id, approve: true });
  const stored = (await t.run((ctx) => ctx.db.get("spotPhotos", replacement!.id)))!.photoId!;
  await expect(tourist.mutation(api.me.deleteAccount, { confirm: "DELETE" })).resolves.toBeNull();
  expect((await tourist.query(api.catalog.spot, place))?.visitorPhotos).toEqual([]);
  expect(await t.run((ctx) => ctx.storage.getUrl(stored))).toBeNull();
});
