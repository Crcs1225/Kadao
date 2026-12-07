import { expect, test } from "@playwright/test";

import { anonymous, api } from "../lib/convex";
import { manilaDate, TENANT } from "../lib/env";

/** What a visitor sees before signing in: the town is set up and every service has listings. */
test.describe("catalog (visitor)", () => {
  const visitor = anonymous();

  test("the town is ready for bookings", async () => {
    expect(await visitor.query(api.catalog.launchStatus, { tenantSlug: TENANT })).toMatchObject({ tenantReady: true, settingsReady: true, terminalReady: true });
  });

  test("ride rates, places and prices are published", async () => {
    const rates = await visitor.query(api.rideRates.current, { tenantSlug: TENANT });
    expect(rates?.card.vehicles.tricycle.enabled).toBe(true);
    const places = await visitor.query(api.catalog.ridePlacesForTenant, { tenantSlug: TENANT });
    expect(places.some((place) => place.id === "terminal")).toBe(true);
    const prices = await visitor.query(api.rideRates.priceList, { tenantSlug: TENANT });
    expect(prices?.prices.length).toBeGreaterThan(0);
    expect(prices!.prices.every((p) => Number.isInteger(p.fare) && p.fare > 0)).toBe(true);
  });

  test("spots, tours, resorts, restaurants, guides and emergency numbers are listed", async () => {
    const onDate = manilaDate();
    const [spots, tours, resorts, restaurants, guides, emergency] = await Promise.all([
      visitor.query(api.catalog.spots, { tenantSlug: TENANT }),
      visitor.query(api.catalog.tours, { tenantSlug: TENANT }),
      visitor.query(api.catalog.resorts, { tenantSlug: TENANT, onDate }),
      visitor.query(api.restaurants.list, { tenantSlug: TENANT, paginationOpts: { numItems: 10, cursor: null } }),
      visitor.query(api.guides.list, { tenantSlug: TENANT, onDate }),
      visitor.query(api.catalog.emergencyNumbers, { tenantSlug: TENANT }),
    ]);
    expect(spots.length, "spots").toBeGreaterThan(0);
    expect(tours.length, "tours").toBeGreaterThan(0);
    expect(resorts.length, "resorts").toBeGreaterThan(0);
    expect(restaurants.page.length, "restaurants").toBeGreaterThan(0);
    expect(guides.length, "guides").toBeGreaterThan(0);
    expect(emergency.length, "emergency numbers").toBeGreaterThan(0);
  });
});
