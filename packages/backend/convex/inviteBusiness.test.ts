import { describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Invites tied to a business (G-05, decided 2026-12-14). */

const TENANT = "bolinao";
type T = Awaited<ReturnType<typeof seededBackend>>;

async function freeResort(t: T, owned = false) {
  return await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", TENANT)).unique())!;
    const owner = owned ? (await ctx.db.query("profiles").first())!._id : null;
    return await ctx.db.insert("resorts", { tenantId: tenant._id, ownerId: owner, name: "Casa Free", description: "Huts", rating: 0, ratingCount: 0, permit: null });
  });
}

const guest = (t: T, email: string) => t.withIdentity({ issuer: "https://clerk.example.test", subject: `user_${email}`, email, emailVerified: true });

describe("invites tied to a business", () => {
  it("refuses to invite an owner for a listing that already has one, or of another kind", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const owned = await freeResort(t, true);
    await expect(root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: owned } })).rejects.toThrow(/listing_has_owner/);
    const free = await freeResort(t);
    await expect(root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "restaurant", claim: { kind: "resort", id: free } })).rejects.toThrow(/invite_business_mismatch/);
    await root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: free } });
    await expect(root.mutation(internal.adminUsers.reserveInvite, { email: "other@casa.ph", role: "resort", claim: { kind: "resort", id: free } })).rejects.toThrow(/listing_invite_pending/);
    expect((await root.query(api.adminUsers.freeListings, { kind: "resort" })).some((l) => l.id === free)).toBe(true);
  });

  it("gives the claimed listing to the invited owner; its leads stay; a mobile is required", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const free = await freeResort(t);
    await t.mutation(api.listingLeads.track, { tenantSlug: TENANT, kind: "resort", listingId: free, event: "view", visitor: "a1b2c3d4e5f6a7b8c9d0", via: "web" });
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: free } });
    await root.mutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: "inv_casa" });
    const owner = guest(t, "owner@casa.ph");
    expect(await owner.query(api.me.previewInvite, { inviteId })).toMatchObject({ role: "resort", business: { name: "Casa Free", kind: "resort", claim: true }, needsPhone: true });
    await expect(owner.mutation(api.me.acceptInvite, { inviteId })).rejects.toThrow(/invalid_details/);
    const profileId = await owner.mutation(api.me.acceptInvite, { inviteId, phone: "+63 917 555 0101" });
    const resort = await t.run((ctx) => ctx.db.get("resorts", free));
    expect(resort?.ownerId).toBe(profileId);
    expect(await t.run(async (ctx) => (await ctx.db.get("profiles", profileId))?.phone)).toBe("09175550101");
    expect(await t.run(async (ctx) => (await ctx.db.query("listingLeads").collect()).filter((l) => l.listingId === free))).toHaveLength(1);
  });

  it("attaches no business when the invite is opened with another email", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const free = await freeResort(t);
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: free } });
    await root.mutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: "inv_casa" });
    const other = guest(t, "someone@else.ph");
    expect(await other.query(api.me.previewInvite, { inviteId })).toBeNull();
    await expect(other.mutation(api.me.acceptInvite, { inviteId, phone: "09175550101" })).rejects.toThrow(/invite_unavailable/);
    expect((await t.run((ctx) => ctx.db.get("resorts", free)))?.ownerId).toBeNull();
  });

  it("refuses the claim at accepting when someone else took the listing meanwhile", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const free = await freeResort(t);
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: free } });
    await root.mutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: "inv_casa" });
    const someone = await t.run(async (ctx) => (await ctx.db.query("profiles").first())!._id);
    await t.run((ctx) => ctx.db.patch("resorts", free, { ownerId: someone }));
    await expect(guest(t, "owner@casa.ph").mutation(api.me.acceptInvite, { inviteId, phone: "09175550101" })).rejects.toThrow(/listing_has_owner/);
  });

  it("carries a new business name from the access request", async () => {
    const t = await seededBackend();
    await t.mutation(api.partnerLeads.submit, { tenantSlug: TENANT, kind: "restaurant", name: "Lita Ramos", phone: "09171112222", email: "lita@kain.ph", businessName: "Kainan ni Lita", message: "" });
    const root = await signInAs(t, "superadmin");
    const [lead] = (await root.query(api.partnerLeads.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "lita@kain.ph", role: "restaurant", leadId: lead!._id });
    expect(await t.run((ctx) => ctx.db.get("accountInvites", inviteId))).toMatchObject({ businessName: "Kainan ni Lita" });
  });

  it("sends Kadao's own invite email (Clerk is told not to) with Clerk's ticket link", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const free = await freeResort(t);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_mock");
    let request: { notify?: boolean } = {};
    vi.stubGlobal("fetch", vi.fn(async (_url: string | URL, options?: RequestInit) => {
      request = JSON.parse(String(options?.body));
      return Response.json({ id: "inv_casa", url: "https://clerk.kadao.test/v1/tickets/accept?ticket=abc" });
    }));
    try {
      await root.action(api.adminUsers.sendInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: free } });
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
    expect(request.notify).toBe(false);
    const [mail] = await t.run((ctx) => ctx.db.query("emailLog").collect());
    expect(mail).toMatchObject({ kind: "invite", to: "owner@casa.ph", subject: "Casa Free is on Kadao. You're invited as its owner.", inviteId: expect.any(String) });
  });
  it("refuses a claim for an account that already manages a listing of that kind", async () => {
    const t = await seededBackend();
    const root = await signInAs(t, "superadmin");
    const free = await freeResort(t);
    const inviteId = await root.mutation(internal.adminUsers.reserveInvite, { email: "owner@casa.ph", role: "resort", claim: { kind: "resort", id: free } });
    await root.mutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: "inv_casa2" });
    const owner = guest(t, "owner@casa.ph");
    // The invited person already owns another resort.
    const identity = await owner.run(async (c) => (await c.auth.getUserIdentity())!.tokenIdentifier);
    await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", TENANT)).unique())!;
      const profileId = await ctx.db.insert("profiles", { tenantId: tenant._id, clerkTokenIdentifier: identity, userId: null, username: "owner@casa.ph", name: "Owner", phone: "09175550101", roles: ["tourist", "resort"], activeRole: "resort", suspended: false });
      await ctx.db.insert("resorts", { tenantId: tenant._id, ownerId: profileId, name: "Casa Mine", description: "Huts", rating: 0, ratingCount: 0, permit: null });
    });
    await expect(owner.mutation(api.me.acceptInvite, { inviteId })).rejects.toThrow(/already_owns_listing/);
    expect((await t.run((ctx) => ctx.db.get("resorts", free)))?.ownerId).toBeNull();
  });
});
