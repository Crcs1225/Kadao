import { BOLINAO_PILOT } from "@kadao/core";
import { describe, expect, it } from "vitest";
import { emptyBackend, seededBackend, signUpTourist } from "../test/helpers";
import { api, internal } from "./_generated/api";

describe("external identity profile links", () => {
  it("resolves only the explicitly linked identity and retains suspension and role checks", async () => {
    const t = await seededBackend();
    const issuer = "https://clerk.example.test";
    const tokenIdentifier = `${issuer}|user_linked`;
    const profileId = await t.run(async (ctx) => {
      const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "admin")).unique();
      if (!profile) throw new Error("Missing seeded admin");
      return profile._id;
    });
    await t.mutation(internal.me.linkClerkAccount, { profileId, subject: "user_linked" });
    await expect(t.mutation(internal.me.linkClerkAccount, { profileId, subject: "user_other" })).rejects.toThrow(/identity_already_linked/);
    const linked = t.withIdentity({ issuer, subject: "user_linked", tokenIdentifier });
    const stranger = t.withIdentity({ issuer, subject: "user_other", tokenIdentifier: `${issuer}|user_other` });
    expect((await linked.query(api.me.profile, {}))?._id).toEqual(profileId);
    expect(await linked.mutation(api.me.ensureProfile, {})).toEqual(profileId);
    expect(await stranger.query(api.me.profile, {})).toBeNull();
    await t.run((ctx) => ctx.db.patch("profiles", profileId, { suspended: true }));
    await expect(linked.mutation(api.me.switchRole, { role: "admin" })).rejects.toThrow(/suspended/);
  });

  it("bootstraps production without demo credentials and allows verified tourist onboarding", async () => {
    const t = emptyBackend();
    const issuer = "https://clerk.example.test";
    const { queue, fees, tours } = BOLINAO_PILOT;
    const bootstrap = { adminSubject: "user_owner", adminName: "Kadao Owner", approvalRef: "test approval", settings: { queue, fees, tours } };
    const tenantId = await t.mutation(internal.me.initializeBolinaoCatalog, {});
    expect(await t.mutation(internal.me.initializeBolinaoCatalog, {})).toBe(tenantId);
    expect(await t.mutation(internal.seed.initialBolinaoFareDraft, {})).toEqual({ created: true, version: 1, destinationsAdded: 6 });
    expect(await t.mutation(internal.seed.initialBolinaoFareDraft, {})).toEqual({ created: false, version: 1, destinationsAdded: 0 });
    await expect(t.query(api.catalog.destinations, { tenantSlug: "bolinao", onDate: "2099-01-01" })).rejects.toThrow(/no_fare_table_in_force/);
    expect(await t.query(api.catalog.launchStatus, { tenantSlug: "bolinao" })).toMatchObject({
      tenantReady: true, settingsReady: false, faresReady: false, terminalReady: false,
    });
    const id = await t.mutation(internal.me.bootstrapBolinao, bootstrap);
    expect(await t.mutation(internal.me.bootstrapBolinao, bootstrap)).toEqual(id);
    await t.run(async (ctx) => {
      const terminalId = await ctx.db.insert("terminals", { tenantId, name: "Test terminal", code: "TEST" });
      for (const rotation of ["ride", "tour"] as const) {
        await ctx.db.insert("queues", { tenantId, terminalId, rotation, line: [], skipsUsed: {}, skipsDate: "" });
      }
    });
    expect(await t.query(api.catalog.launchStatus, { tenantSlug: "bolinao" })).toMatchObject({
      tenantReady: true, settingsReady: true, faresReady: false, terminalReady: true,
    });
    await expect(t.mutation(internal.me.bootstrapBolinao, { ...bootstrap, adminSubject: "user_other" }))
      .rejects.toThrow(/tenant_already_initialized/);
    const owner = t.withIdentity({ issuer, subject: "user_owner", tokenIdentifier: `${issuer}|user_owner` });
    expect(await owner.query(api.me.profile, {})).toMatchObject({ activeRole: "super_admin" });
    expect(await owner.query(api.admin.settings, { onDate: "2099-01-01" })).toMatchObject({ inForceVersion: 1 });
    const identity = { issuer, subject: "user_guest", tokenIdentifier: `${issuer}|user_guest`, email: "guest@example.test" };
    await expect(t.withIdentity(identity).mutation(api.me.ensureProfile, {})).rejects.toThrow(/verified_email_required/);
    const guest = t.withIdentity({ ...identity, emailVerified: true });
    const guestId = await guest.mutation(api.me.ensureProfile, {});
    expect(await guest.query(api.me.profile, {})).toMatchObject({ _id: guestId, activeRole: "tourist", roles: ["tourist"] });
    expect(await t.run((ctx) => ctx.db.query("users").take(1))).toEqual([]);
  });

  it("links a verified Clerk email to the tourist's earlier email account, never to a staff or already-linked one", async () => {
    const t = await seededBackend();
    const issuer = "https://clerk.example.test";
    const legacy = await signUpTourist(t, "ana@example.com");
    const legacyId = (await legacy.query(api.me.profile, {}))!._id;

    const clerk = t.withIdentity({ issuer, subject: "user_ana", tokenIdentifier: `${issuer}|user_ana`, email: "Ana@Example.com", emailVerified: true });
    expect(await clerk.mutation(api.me.ensureProfile, {})).toEqual(legacyId);
    expect((await clerk.query(api.me.profile, {}))?._id).toEqual(legacyId);
    const after = await t.run(async (ctx) => ({
      log: (await ctx.db.query("auditLog").collect()).map((x) => x.action),
      notes: (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", legacyId)).collect()).map((n) => n.title),
    }));
    expect(after.log).toContain("account.clerk_linked");
    expect(after.notes).toContain("New sign-in linked");

    // A second Clerk user with the same email cannot take the account over.
    const other = t.withIdentity({ issuer, subject: "user_evil", tokenIdentifier: `${issuer}|user_evil`, email: "ana@example.com", emailVerified: true });
    await expect(other.mutation(api.me.ensureProfile, {})).rejects.toThrow(/profile_reserved/);

    // A tourist account that also holds a staff role is linked only by an admin.
    const staff = await signUpTourist(t, "staff@example.com");
    const staffId = (await staff.query(api.me.profile, {}))!._id;
    await t.run((ctx) => ctx.db.patch("profiles", staffId, { roles: ["tourist", "admin"] }));
    const staffClerk = t.withIdentity({ issuer, subject: "user_staff", tokenIdentifier: `${issuer}|user_staff`, email: "staff@example.com", emailVerified: true });
    await expect(staffClerk.mutation(api.me.ensureProfile, {})).rejects.toThrow(/profile_reserved/);
  });
});
