import resendComponent from "@convex-dev/resend/test";
import { describe, expect, it } from "vitest";

import { seededBackend as seeded, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { leadFollowsInvite } from "./lib/leadInvites";
import { localDate } from "./lib/time";

/** Fixes from the second review of partner growth Parts A to C (2026-12-14). */

const TENANT = "bolinao";
const DAY = 86_400_000;
const VISITOR = "abcdefghijklmnop1234";

async function seededBackend() {
  const t = await seeded();
  resendComponent.register(t);
  return t;
}

const kubo = (t: TestBackend) => t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!);
const listed = async (t: TestBackend) =>
  (await t.query(api.restaurants.list, { tenantSlug: TENANT, paginationOpts: { numItems: 24, cursor: null } })).page.find((r) => r.name === "Kubo sa Dagat")!;

async function makeTrusted(t: TestBackend) {
  const admin = await signInAs(t, "admin");
  const r = await kubo(t);
  const year = localDate(Date.now() + 365 * DAY);
  await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "sanitary_permit", expiresOn: year });
  await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "bir_2303", expiresOn: year });
  expect((await listed(t)).trusted).toBe(true);
  return { admin, r };
}

describe("Kadao Trusted follows the owner's account", () => {
  it("a suspended owner loses the gold badge everywhere; reactivating brings it back", async () => {
    const t = await seededBackend();
    const { r } = await makeTrusted(t);
    const superAdmin = await signInAs(t, "superadmin");
    await superAdmin.mutation(api.adminUsers.update, { profileId: r.ownerId!, suspended: true });
    expect((await listed(t))?.trusted ?? false).toBe(false);
    await superAdmin.mutation(api.adminUsers.update, { profileId: r.ownerId!, suspended: false });
    expect((await listed(t)).trusted).toBe(true);
  });

  it("no reminder for a suspended owner, and papers long past their date are deleted with their files", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const r = await kubo(t);
    await admin.mutation(api.trust.record, { kind: "restaurant", listingId: r._id, paper: "sanitary_permit", expiresOn: localDate(Date.now() + 30 * DAY) });
    await t.run((ctx) => ctx.db.patch("profiles", r.ownerId!, { suspended: true }));
    const notices = async () => await t.run(async (ctx) => (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", r.ownerId!)).collect()).filter((n) => n.title.includes("expires")).length);
    await t.mutation(internal.trust.remindExpiring, {});
    expect(await notices()).toBe(0);

    const old = await t.run(async (ctx) => {
      const fileId = await ctx.storage.store(new Blob(["paper"]));
      const id = await ctx.db.insert("partnerPapers", {
        tenantId: r.tenantId, kind: "restaurant", listingId: r._id, paper: "fire_safety", fileId, expiresOn: localDate(Date.now() - 90 * DAY),
        status: "approved", sentBy: r.ownerId!, sentAt: Date.now() - 400 * DAY,
      });
      return { id, fileId };
    });
    await t.mutation(internal.trust.remindExpiring, {});
    expect(await t.run((ctx) => ctx.db.get("partnerPapers", old.id))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(old.fileId))).toBeNull();
  });
});

describe("access requests", () => {
  it("a number marked as Spam adds nothing more, so it cannot fill the day's cap", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const send = () => t.mutation(api.partnerLeads.submit, { tenantSlug: TENANT, kind: "driver", name: "Spam Bot", phone: "09171234567", message: "hi" });
    await send();
    const lead = await t.run(async (ctx) => (await ctx.db.query("partnerLeads").filter((q) => q.eq(q.field("phone"), "09171234567")).first())!);
    await admin.mutation(api.partnerLeads.update, { leadId: lead._id, status: "spam" });
    for (let i = 0; i < 3; i++) await send();
    expect(await t.run(async (ctx) => (await ctx.db.query("partnerLeads").filter((q) => q.eq(q.field("phone"), "09171234567")).collect()).length)).toBe(1);
  });

  it("an older invite running out does not undo a newer one", async () => {
    const t = await seededBackend();
    const { leadId, first, second } = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").first())!;
      const admin = (await ctx.db.query("profiles").filter((q) => q.eq(q.field("activeRole"), "super_admin")).first())!;
      const leadId = await ctx.db.insert("partnerLeads", { tenantId: tenant._id, kind: "resort", name: "Ana", phone: "09170000000", message: "", status: "contacted", submittedAt: Date.now() });
      const invite = () => ctx.db.insert("accountInvites", { tenantId: tenant._id, role: "resort", actorId: admin._id, status: "pending", expiresAt: Date.now() + DAY, leadId });
      return { leadId, first: await invite(), second: await invite() };
    });
    await t.run(async (ctx) => {
      await leadFollowsInvite(ctx, leadId, "sent", first);
      await leadFollowsInvite(ctx, leadId, "sent", second);
      await leadFollowsInvite(ctx, leadId, "expired", first);
    });
    expect((await t.run((ctx) => ctx.db.get("partnerLeads", leadId)))!.status).toBe("invited");
    await t.run((ctx) => leadFollowsInvite(ctx, leadId, "expired", second));
    expect((await t.run((ctx) => ctx.db.get("partnerLeads", leadId)))!.status).toBe("contacted");
  });
});

describe("traffic Kadao sends", () => {
  it("the owner opening their own page is not counted as a guest", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const r = await kubo(t);
    const rows = () => t.run(async (ctx) => (await ctx.db.query("listingLeads").filter((q) => q.eq(q.field("listingId"), r._id)).collect()).length);
    await owner.mutation(api.listingLeads.track, { tenantSlug: TENANT, kind: "restaurant", listingId: r._id, event: "view", visitor: VISITOR, via: "web" });
    expect(await rows()).toBe(0);
    await t.mutation(api.listingLeads.track, { tenantSlug: TENANT, kind: "restaurant", listingId: r._id, event: "view", visitor: VISITOR, via: "web" });
    expect(await rows()).toBe(1);
  });
});
