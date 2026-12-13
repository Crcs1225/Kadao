import { expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

it("keeps restaurant and guide screens readable before operations settings take effect", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  const onDate = localDate(Date.now());
  const tenantSlug = "bolinao";
  const guides = await t.query(api.guides.list, { tenantSlug, onDate });
  const restaurant = (await owner.query(api.restaurants.mine, {}))!.restaurant;

  await t.run(async (ctx) => {
    for (const version of await ctx.db.query("settingsVersions").collect()) {
      await ctx.db.patch("settingsVersions", version._id, { effectiveFrom: "2099-01-01" });
    }
  });

  const listing = await t.query(api.restaurants.get, { tenantSlug, restaurantId: restaurant._id, onDate });
  expect(listing).toMatchObject({ acceptsEvents: true, eventMaxDaysAhead: null });
  expect(listing!.menu.length).toBeGreaterThan(0);
  expect(await owner.query(api.restaurantOrders.kitchenRules, {})).toBeNull();
  const guide = await t.query(api.guides.get, { guideId: guides[0]!._id, onDate });
  expect(guide).toMatchObject({ name: guides[0]!.name, bookingOpen: false, freeDates: [] });
});

it("refuses both price quotes and charter bookings without a published production rate card", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const trip = { vehicle: "tricycle", tripType: "half_day", from: "terminal" } as const;
  vi.stubEnv("DEMO_MODE", "false");
  try {
    expect(await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...trip }))
      .toEqual({ unavailable: "ride_rates_not_published" });
    await expect(tourist.mutation(api.bookings.createCharter, {
      ...trip, pickupAt: Date.now() + 10_800_000,
      expected: { rateVersion: 0, settingsVersion: 1, total: 100 },
    })).rejects.toThrow(/ride_rates_not_published/);
  } finally {
    vi.unstubAllEnvs();
  }
});
