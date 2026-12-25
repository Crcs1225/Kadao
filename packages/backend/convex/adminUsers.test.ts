import type { Role } from "@kadao/core";
import type { FunctionReturnType } from "convex/server";
import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

it("finds an account far down the list with one request, by search and by status", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  await t.run(async (ctx) => {
    const { _id, _creationTime, ...base } = (await ctx.db.query("profiles").filter((q) => q.eq(q.field("activeRole"), "tourist")).first())!;
    void _id; void _creationTime;
    await ctx.db.insert("profiles", { ...base, userId: null, clerkTokenIdentifier: undefined, name: "Oldest Person", username: "oldest_person", suspended: true });
    for (let i = 0; i < 120; i++) await ctx.db.insert("profiles", { ...base, userId: null, clerkTokenIdentifier: undefined, name: `Newer ${i}`, username: `newer_${i}`, suspended: false });
  });
  const find = async (args: object) => (await admin.query(api.adminUsers.list, { ...args, paginationOpts: { cursor: null, numItems: 20 } })).page.map((row) => row.username);
  expect(await find({ search: "oldest" })).toEqual(["oldest_person"]);
  expect(await find({ access: "suspended" })).toContain("oldest_person");
  expect(await find({})).toHaveLength(20);
});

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

  await driver.mutation(api.dispatch.goOnline, {});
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

it("the super admin changes roles directly, with the checks of an invitation or a removal", async () => {
  const t = await seededBackend();
  const root = await signInAs(t, "superadmin");
  const admin = await signInAs(t, "admin");
  const driver = await signInAs(t, "driver01");
  const profile = async (username: string) => (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique()))!;
  const set = async (who: typeof root, username: string, roles: Role[]) => {
    const p = await profile(username);
    return who.mutation(api.adminUsers.setRoles, { profileId: p._id, roles, expected: p.roles });
  };

  // Only the super admin, and never on themselves.
  await expect(set(admin, "tourist", ["tourist", "driver"])).rejects.toThrow(/forbidden/);
  await expect(set(driver, "driver01", ["super_admin"])).rejects.toThrow(/forbidden/);
  await expect(set(root, "superadmin", ["tourist"])).rejects.toThrow(/forbidden/);
  expect(await admin.query(api.adminUsers.detail, { profileId: (await profile("tourist"))._id })).toMatchObject({ rolesChangeable: false });

  // A tourist becomes a driver too, keeps travelling, and still has to send papers.
  await set(root, "tourist", ["driver"]);
  expect(await profile("tourist")).toMatchObject({ roles: ["tourist", "driver"], activeRole: "tourist" });
  const tourist = await signInAs(t, "tourist");
  await tourist.mutation(api.me.switchRole, { role: "driver" });
  expect(await tourist.query(api.dispatch.driverAccount, {})).toBeNull();
  // Taking away the role in use sends them back to tourist.
  await set(root, "tourist", ["tourist"]);
  expect(await profile("tourist")).toMatchObject({ roles: ["tourist"], activeRole: "tourist" });

  // Stale, empty and retired choices.
  const touristId = (await profile("tourist"))._id;
  await expect(root.mutation(api.adminUsers.setRoles, { profileId: touristId, roles: ["guide"], expected: ["tourist", "driver"] })).rejects.toThrow(/roles_changed/);
  await expect(set(root, "driver01", [])).rejects.toThrow(/role_required/);
  await expect(set(root, "tourist", ["toda_dispatcher"])).rejects.toThrow(/role_not_offered/);

  // Owners keep the role while they own a listing.
  await expect(set(root, "resort", ["tourist"])).rejects.toThrow(/role_has_listing/);

  // A guide with a tour coming up keeps the role.
  const guide = await profile("guide01");
  const tour = await t.run(async (ctx) => {
    const g = (await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", guide._id)).unique())!;
    return await ctx.db.insert("guideBookings", {
      tenantId: g.tenantId, guideId: g._id, touristId, date: "2099-01-01", startTime: "09:00", groupSize: 2,
      request: { kind: "fullDay" }, quote: { lines: [], total: 0 }, note: "", status: "accepted",
    });
  });
  await expect(set(root, "guide01", ["tourist"])).rejects.toThrow(/role_has_tours/);
  await t.run((ctx) => ctx.db.patch("guideBookings", tour, { status: "cancelled" }));
  await set(root, "guide01", ["tourist"]);

  // An online driver goes off duty when the role goes.
  await driver.mutation(api.dispatch.goOnline, {});
  await set(root, "driver01", ["tourist"]);
  await set(root, "driver01", ["driver"]);
  await driver.mutation(api.me.switchRole, { role: "driver" });
  expect(await driver.query(api.dispatch.driverHome, { onDate: new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10) })).toMatchObject({ checkedIn: false });

  // A new super admin works at once, is undone from Invitations, and cannot be changed here.
  await set(root, "tourist", ["super_admin"]);
  await tourist.mutation(api.me.switchRole, { role: "super_admin" });
  await expect(set(root, "tourist", ["tourist"])).rejects.toThrow(/forbidden/);
  const { page } = await root.query(api.adminUsers.listInvites, { paginationOpts: { cursor: null, numItems: 10 } });
  const grant = page.find((row) => row.role === "super_admin" && row.removable)!;
  await root.mutation(api.adminUsers.removeInvitedRole, { inviteId: grant._id });
  expect(await profile("tourist")).toMatchObject({ roles: ["tourist"], activeRole: "tourist" });

  const log = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((row) => row.action === "user.set_roles").map((row) => row.detail));
  expect(log.slice(0, 2)).toEqual(["+driver", "-driver"]);
});

it("a new driver or guide is told how to send their papers; someone Kadao already checked is not", async () => {
  const t = await seededBackend();
  const root = await signInAs(t, "superadmin");
  const profile = async (username: string) => (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique()))!;
  const set = async (username: string, roles: Role[]) => {
    const p = await profile(username);
    await root.mutation(api.adminUsers.setRoles, { profileId: p._id, roles, expected: p.roles });
    return await t.run((ctx) => ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).order("desc").first());
  };

  const asked = (await set("tourist", ["tourist", "driver"]))!;
  expect(asked).toMatchObject({ partnerForm: "driver", title: "Next step: send your driver papers" });
  // The words of the buttons in the app.
  expect(asked.body).toContain("Switch to driving");
  expect(asked.body).toContain("Fill in the driver form");
  expect(await t.query(internal.push.toSend, { notificationId: asked._id })).toMatchObject({ partnerForm: "driver" });

  await set("driver01", ["tourist"]);
  const back = (await set("driver01", ["driver"]))!;
  expect(back.title).toBe("Your Kadao access changed");
  expect(back.partnerForm).toBeUndefined();
});
