import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

it("scopes account reads and changes and returns the linked records for each role", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const viewer = await signInAs(t, "lgu");
  const driver = await signInAs(t, "driver01");
  const { page } = await admin.query(api.adminUsers.list, { paginationOpts: { cursor: null, numItems: 50 } });
  const driverId = page.find((entry) => entry.username === "driver01")!.id;
  const resortId = page.find((entry) => entry.username === "resort")!.id;
  const guideId = page.find((entry) => entry.username === "guide01")!.id;
  const adminId = page.find((entry) => entry.username === "admin")!.id;

  await expect(viewer.query(api.adminUsers.detail, { profileId: driverId })).rejects.toThrow(/forbidden/);
  await expect(viewer.mutation(api.adminUsers.update, { profileId: driverId, suspended: true })).rejects.toThrow(/forbidden/);
  await expect(admin.query(api.adminUsers.detail, { profileId: "invalid" })).resolves.toBeNull();
  await expect(admin.query(api.adminUsers.detail, { profileId: driverId })).resolves.toMatchObject({ driver: { status: "approved" } });
  await expect(admin.query(api.adminUsers.detail, { profileId: guideId })).resolves.toMatchObject({ guide: { status: "approved" } });
  await expect(admin.query(api.adminUsers.detail, { profileId: resortId })).resolves.toMatchObject({ resorts: [{ name: "Patar Seaside Cottages" }] });
  await expect(admin.mutation(api.adminUsers.update, { profileId: adminId, suspended: true })).rejects.toThrow(/forbidden/);

  await driver.mutation(api.dispatch.checkIn, { terminalCode: "BLN-T1" });
  await admin.mutation(api.adminUsers.update, { profileId: driverId, name: " Updated Driver ", suspended: true });
  await expect(driver.query(api.dispatch.driverAccount, {})).rejects.toThrow(/suspended/);
  await admin.mutation(api.adminUsers.update, { profileId: driverId, suspended: false });
  await expect(driver.query(api.dispatch.driverHome, { onDate: new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10) }))
    .resolves.toMatchObject({ checkedIn: false, driver: { name: "Updated Driver" } });
});
