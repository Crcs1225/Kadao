import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api } from "./_generated/api";

/** An account that holds a role but no record yet (as after accepting a beta invitation). */
async function accountWithRole(t: TestBackend, email: string, role: "driver" | "guide") {
  const client = await signUpTourist(t, email);
  await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", email)).unique())!;
    await ctx.db.patch("profiles", p._id, { roles: ["tourist", role], activeRole: role });
  });
  return client;
}

describe("onboarding accounts without a record", () => {
  it("a driver account adds its license and vehicle papers as pending; the admin is told and approves it", async () => {
    const t = await seededBackend();
    const driver = await accountWithRole(t, "new.driver@example.com", "driver");
    expect(await driver.query(api.dispatch.driverAccount, {})).toBeNull();
    const papers = { licenseNo: "n01-23-456789", registrationNo: "or 7654321", acceptTerms: true as const };
    // Only tricycles for now: motorcycles and cars are "coming soon".
    await expect(driver.mutation(api.dispatch.registerDriver, { ...papers, plate: "ab 1234", vehicle: "car", hasSmartphone: true })).rejects.toThrow(/vehicle_coming_soon/);
    await expect(driver.mutation(api.dispatch.registerDriver, { ...papers, licenseNo: "x", plate: "ab 1234", vehicle: "tricycle", hasSmartphone: true })).rejects.toThrow(/invalid_driver_account/);
    const driverId = await driver.mutation(api.dispatch.registerDriver, { ...papers, plate: "ab 1234", vehicle: "tricycle", hasSmartphone: true });
    expect(await driver.query(api.dispatch.driverAccount, {})).toMatchObject({ status: "pending", plate: "AB 1234" });
    expect(await t.run((ctx) => ctx.db.get("drivers", driverId))).toMatchObject({ licenseNo: "N01-23-456789", registrationNo: "OR 7654321", termsAcceptedAt: expect.any(Number) });
    await expect(driver.mutation(api.dispatch.registerDriver, { ...papers, plate: "X 1", vehicle: "tricycle", hasSmartphone: false })).rejects.toThrow(/driver_already_registered/);
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.some((n) => n.title === "Driver to verify")).toBe(true);
    const admin = await signInAs(t, "admin");
    await admin.mutation(api.adminDrivers.setDriverStatus, { driverId, status: "approved" });
    expect(await driver.query(api.dispatch.driverAccount, {})).toMatchObject({ status: "approved" });
  });

  it("a guide account sets up a pending, hidden profile", async () => {
    const t = await seededBackend();
    const guide = await accountWithRole(t, "new.guide@example.com", "guide");
    expect(await guide.query(api.guides.myStatus, {})).toBeNull();
    await expect(guide.mutation(api.guides.register, { bio: "short", specialties: [], hourlyRate: 30000 })).rejects.toThrow(/invalid_profile/);
    await guide.mutation(api.guides.register, { bio: "Onboarding test guide: caves and falls.", specialties: ["Caves"], hourlyRate: 30000 });
    expect(await guide.query(api.guides.myStatus, {})).toEqual({ status: "pending" });
    const row = await t.run(async (ctx) => (await ctx.db.query("guides").collect()).find((g) => g.bio.startsWith("Onboarding test guide")));
    expect(row).toMatchObject({ visible: false, certificate: null, rates: { hourly: 30000 } });
  });

  it("the admin links a resort to its owner's account, which gets the resort role", async () => {
    const t = await seededBackend();
    await signUpTourist(t, "owner@example.com");
    const admin = await signInAs(t, "admin");
    const resortId = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").first())!;
      return await ctx.db.insert("resorts", { tenantId: tenant._id, ownerId: null, name: "New Cove", description: "", rating: 0, ratingCount: 0, permit: null });
    });
    await expect(admin.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: "nobody@example.com" })).rejects.toThrow(/owner_account_not_found/);
    await admin.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: " Owner@Example.com " });
    const owner = await t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "owner@example.com")).unique())!);
    expect(owner.roles).toContain("resort");
    expect((await t.run((ctx) => ctx.db.get("resorts", resortId)))!.ownerId).toBe(owner._id);
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: "owner@example.com" })).rejects.toThrow(/forbidden/);
  });
});
