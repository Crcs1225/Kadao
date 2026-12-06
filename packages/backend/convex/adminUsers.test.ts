import type { FunctionReturnType } from "convex/server";
import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

it("paginates tenant accounts with search and access filters and lets authorized staff edit profile details", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const viewer = await signInAs(t, "lgu");
  await signInAs(t, "driver01");
  const args = { activeRole: "driver" as const, access: "active" as const, search: " DRIVER01 " };
  type UserPage = FunctionReturnType<typeof api.adminUsers.list>;
  const matches: UserPage["page"] = [];
  let cursor: string | null = null;
  do {
    const result: UserPage = await admin.query(api.adminUsers.list, { ...args, paginationOpts: { cursor, numItems: 2 } });
    matches.push(...result.page);
    cursor = result.isDone ? null : result.continueCursor;
  } while (cursor);
  expect(matches.map((row) => row.username)).toEqual(["driver01"]);
  await expect(viewer.query(api.adminUsers.list, { ...args, paginationOpts: { cursor: null, numItems: 2 } })).rejects.toThrow(/forbidden/);

  const { page } = await admin.query(api.adminUsers.list, { activeRole: "admin", paginationOpts: { cursor: null, numItems: 2 } });
  const adminId = page[0]!.id;
  const { page: privileged } = await admin.query(api.adminUsers.list, { activeRole: "super_admin", paginationOpts: { cursor: null, numItems: 2 } });
  const privilegedId = privileged[0]!.id;
  await expect(admin.mutation(api.adminUsers.revealPersonalDetails, { profileId: privilegedId })).rejects.toThrow(/forbidden/);
  await expect(admin.mutation(api.adminUsers.updatePersonalDetails, { profileId: privilegedId, name: "Changed" })).rejects.toThrow(/forbidden/);
  const details = { profileId: adminId, name: "Updated Admin", phone: "0917 123 4567", birthday: null, address: null, emergencyContact: null };
  await expect(viewer.mutation(api.adminUsers.updatePersonalDetails, details)).rejects.toThrow(/forbidden/);
  await expect(admin.mutation(api.adminUsers.updatePersonalDetails, { ...details, birthday: "2000-02-31" })).rejects.toThrow(/invalid_details/);
  await admin.mutation(api.adminUsers.updatePersonalDetails, details);
  const summary = await admin.query(api.adminUsers.detail, { profileId: adminId });
  expect(summary).toMatchObject({ name: "Updated Admin", manageable: false });
  expect(summary).not.toHaveProperty("phone");
  await expect(viewer.mutation(api.adminUsers.revealPersonalDetails, { profileId: adminId })).rejects.toThrow(/forbidden/);
  const snapshot = await admin.mutation(api.adminUsers.revealPersonalDetails, { profileId: adminId });
  expect(snapshot.phone).toBe("09171234567");
  await t.run((ctx) => ctx.db.patch("profiles", adminId, { birthday: "2000-02-31", phone: "09181234567" }));
  await expect(admin.mutation(api.adminUsers.updatePersonalDetails, {
    profileId: adminId, expected: snapshot, phone: "09191234567",
  })).rejects.toThrow(/profile_details_changed/);
  await admin.mutation(api.adminUsers.updatePersonalDetails, { profileId: adminId, expected: snapshot, name: "Corrected Admin" });
  await admin.mutation(api.adminUsers.updatePersonalDetails, { profileId: adminId, name: "Corrected Admin" });
  await expect(t.run((ctx) => ctx.db.get("profiles", adminId))).resolves.toMatchObject({
    name: "Corrected Admin", phone: "09181234567", birthday: "2000-02-31",
  });
  const detailsAudit = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((row) => row.entityId === adminId));
  expect(detailsAudit.map(({ action, detail }) => ({ action, detail }))).toEqual([
    { action: "user.update_details", detail: "name, phone" },
    { action: "user.reveal_details", detail: "" },
    { action: "user.update_details", detail: "name" },
  ]);
  expect(await t.run((ctx) => ctx.db.query("auditLog").collect())).toEqual(expect.arrayContaining([expect.objectContaining({ action: "user.update_details", entityId: adminId })]));
});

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

  await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
  await admin.mutation(api.adminUsers.update, { profileId: driverId, name: " Updated Driver ", suspended: true });
  await expect(driver.query(api.dispatch.driverAccount, {})).rejects.toThrow(/suspended/);
  await admin.mutation(api.adminUsers.update, { profileId: driverId, suspended: false });
  await expect(driver.query(api.dispatch.driverHome, { onDate: new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10) }))
    .resolves.toMatchObject({ checkedIn: false, driver: { name: "Updated Driver" } });
});

it("the super admin can suspend an admin; an admin cannot, and nobody manages a super admin", async () => {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");
  const admin = await signInAs(t, "admin");
  const adminId = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "admin")).unique()))!._id;
  const superId = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "superadmin")).unique()))!._id;
  await expect(admin.mutation(api.adminUsers.update, { profileId: superId, suspended: true })).rejects.toThrow(/forbidden/);
  await superAdmin.mutation(api.adminUsers.update, { profileId: adminId, suspended: true });
  expect((await t.run((ctx) => ctx.db.get("profiles", adminId)))!.suspended).toBe(true);
  await expect(superAdmin.mutation(api.adminUsers.update, { profileId: superId, suspended: true })).rejects.toThrow(/forbidden/);
});
