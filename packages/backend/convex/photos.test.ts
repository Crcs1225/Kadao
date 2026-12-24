import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";
import { storePhotos } from "./media";

/** A JPEG as big as a phone sends: the first bytes are what the server checks. */
function jpeg(size: number) {
  const bytes = new Uint8Array(size);
  bytes.set([255, 216, 255]);
  return { bytes: bytes.buffer, mime: "image/jpeg" };
}

/** A tourist whose driver never came, so the trip can be reported. */
async function reportableTrip() {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  await driver.mutation(api.dispatch.goOnline, {});
  const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  const offer = (await driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) })).offer!;
  await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
  await t.run((ctx) => ctx.db.patch("bookings", bookingId, { assignedAt: Date.now() - 3 * 3_600_000 }));
  await tourist.mutation(api.bookings.giveUpOnDriver, { bookingId, action: "cancel" });
  const files = () => t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
  return { t, tourist, files, report: { bookingId, category: "driver_no_show" as const, text: "" } };
}

it("a trip report takes a normal phone photo and keeps it", async () => {
  const { t, tourist, files, report } = await reportableTrip();
  const before = await files();
  await tourist.action(api.safety.submitReport, { ...report, photo: jpeg(2 * 1024 * 1024) });
  expect(await files()).toBe(before + 1);
  expect((await t.run((ctx) => ctx.db.query("reports").first()))!.photoIds).toHaveLength(1);
});

it("a file that is not the photo it claims to be, or is too big, is refused before it is stored", async () => {
  const { tourist, files, report } = await reportableTrip();
  const before = await files();
  await expect(tourist.action(api.safety.submitReport, { ...report, photo: { ...jpeg(100), mime: "image/png" } })).rejects.toThrow("invalid_photo");
  await expect(tourist.action(api.safety.submitReport, { ...report, photo: jpeg(5 * 1024 * 1024 + 1) })).rejects.toThrow("invalid_photo");
  expect(await files()).toBe(before);
});

it("a refused record leaves no photo behind", async () => {
  const { tourist, files } = await reportableTrip();
  const before = await files();
  let stored = 0;
  await expect(tourist.action(async (ctx) => await storePhotos(ctx, [jpeg(100), jpeg(200)], { limit: 2, code: "invalid_photo" }, async (ids) => {
    stored = ids.length;
    throw new Error("refused");
  }))).rejects.toThrow("refused");
  expect(stored).toBe(2);
  expect(await files()).toBe(before);
});
