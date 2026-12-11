import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

it("ranks approved drivers and keeps each tourist's favorites scoped to their account", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const { ranked } = await tourist.query(api.touristDrivers.dashboard, {});
  expect(ranked.length).toBeGreaterThan(1);
  expect(ranked[0]!.rating).toBeGreaterThanOrEqual(ranked[1]!.rating);
  const driverId = ranked[0]!.id;
  await expect(admin.mutation(api.touristDrivers.setFavorite, { driverId, favorite: true })).rejects.toThrow(/forbidden/);
  await tourist.mutation(api.touristDrivers.setFavorite, { driverId, favorite: true });
  await tourist.mutation(api.touristDrivers.setFavorite, { driverId, favorite: true });
  expect((await tourist.query(api.touristDrivers.dashboard, {})).favorites.map((driver) => driver.id)).toEqual([driverId]);
  await admin.mutation(api.adminDrivers.setDriverStatus, { driverId, status: "suspended" });
  expect(await tourist.query(api.touristDrivers.dashboard, {})).toMatchObject({ favorites: [], unavailable: [driverId] });
  await tourist.mutation(api.touristDrivers.setFavorite, { driverId, favorite: false });
  expect((await tourist.query(api.touristDrivers.dashboard, {})).unavailable).toEqual([]);
});
