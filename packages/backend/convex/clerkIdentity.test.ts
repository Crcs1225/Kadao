import { BOLINAO_PILOT } from "@kadao/core";
import { describe, expect, it } from "vitest";
import { emptyBackend, seededBackend } from "../test/helpers";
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
    await t.run((ctx) => ctx.db.insert("terminals", { tenantId, name: "Test terminal", code: "TEST" }));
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
});
