import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Requests for access (decided 2026-12-13): a public form; admins call back, then invite or make the account. */

const TENANT = "bolinao";
const form = { tenantSlug: TENANT, kind: "boat" as const, name: "Rosel Cruz", phone: "0917 123 4567", businessName: "Silaki boat", message: "I run boat trips to Silaki Island." };

describe("access requests", () => {
  it("anyone can send one; the admins are told and see it under New", async () => {
    const t = await seededBackend();
    expect(await t.mutation(api.partnerLeads.submit, form)).toEqual({ ok: true, already: false });
    const admin = await signInAs(t, "admin");
    expect(await admin.query(api.partnerLeads.newCount, {})).toBe(1);
    const page = await admin.query(api.partnerLeads.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page[0]).toMatchObject({ kind: "boat", name: "Rosel Cruz", phone: "09171234567", businessName: "Silaki boat", status: "new" });
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.some((n) => n.title === "Access request: Boat operator")).toBe(true);
  });

  it("checks the details, keeps one open request per phone, and drops bots", async () => {
    const t = await seededBackend();
    await expect(t.mutation(api.partnerLeads.submit, { ...form, phone: "12345" })).rejects.toThrow(/invalid_details/);
    await expect(t.mutation(api.partnerLeads.submit, { ...form, email: "not-an-email" })).rejects.toThrow(/invalid_details/);
    await t.mutation(api.partnerLeads.submit, form);
    expect(await t.mutation(api.partnerLeads.submit, { ...form, message: "again" })).toEqual({ ok: true, already: true });
    expect(await t.mutation(api.partnerLeads.submit, { ...form, phone: "09181234567", website: "http://spam" })).toEqual({ ok: true, already: false });
    expect(await t.run((ctx) => ctx.db.query("partnerLeads").collect())).toHaveLength(1);
  });

  it("only staff see and update requests; closed ones are deleted after 90 days", async () => {
    const t = await seededBackend();
    await t.mutation(api.partnerLeads.submit, form);
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.query(api.partnerLeads.newCount, {})).rejects.toThrow();
    const admin = await signInAs(t, "admin");
    const [lead] = (await admin.query(api.partnerLeads.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page;
    await expect(tourist.mutation(api.partnerLeads.update, { leadId: lead!._id, status: "declined" })).rejects.toThrow();
    await admin.mutation(api.partnerLeads.update, { leadId: lead!._id, status: "account_created", note: "Made driver account rosel" });
    expect(await admin.query(api.partnerLeads.newCount, {})).toBe(0);
    const done = (await admin.query(api.partnerLeads.list, { status: "account_created", paginationOpts: { numItems: 10, cursor: null } })).page;
    expect(done[0]).toMatchObject({ note: "Made driver account rosel", handledByName: expect.any(String) });

    await t.run((ctx) => ctx.db.patch("partnerLeads", lead!._id, { submittedAt: Date.now() - 91 * 86_400_000, handledAt: Date.now() - 91 * 86_400_000 }));
    await t.mutation(internal.partnerLeads.purgeClosed, {});
    expect(await t.run((ctx) => ctx.db.query("partnerLeads").collect())).toHaveLength(0);
  });
});

describe("a request from someone who already has an account", () => {
  const lead = async (who: Awaited<ReturnType<typeof signInAs>>) => (await who.query(api.partnerLeads.list, { status: "new", paginationOpts: { numItems: 10, cursor: null } })).page[0]!;

  it("shows the account with the same number or email, and only the super admin can give the role", async () => {
    const t = await seededBackend();
    const tourist = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique()))!;
    // Account pages may keep the number as "+639…"; the request form keeps "09…".
    await t.run((ctx) => ctx.db.patch("profiles", tourist._id, { phone: "+639171234567" }));
    await t.mutation(api.partnerLeads.submit, { ...form, kind: "driver" });
    expect((await lead(await signInAs(t, "admin"))).accounts).toMatchObject([{ id: tourist._id, username: "tourist", samePhone: true, sameEmail: false, canGiveRole: false }]);
    expect((await lead(await signInAs(t, "superadmin"))).accounts).toMatchObject([{ id: tourist._id, canGiveRole: true }]);
    await t.run((ctx) => ctx.db.patch("profiles", tourist._id, { suspended: true }));
    expect((await lead(await signInAs(t, "superadmin"))).accounts).toMatchObject([{ suspended: true, canGiveRole: false }]);
  });

  it("matches the email too, and never an account of another town or a deleted one", async () => {
    const t = await seededBackend();
    await t.mutation(api.partnerLeads.submit, { ...form, kind: "driver", phone: "09995550001", email: "Ana@Example.com" });
    const root = await signInAs(t, "superadmin");
    expect((await lead(root)).accounts).toEqual([]);
    const tourist = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique()))!;
    const { _id, _creationTime, userId: _user, ...copy } = tourist;
    const id = await t.run((ctx) => ctx.db.insert("profiles", { ...copy, userId: null, username: "ana@example.com", phone: null }));
    expect((await lead(root)).accounts).toMatchObject([{ id, sameEmail: true, samePhone: false }]);
    await t.run(async (ctx) => {
      const { _id: _t, _creationTime: _c, ...town } = (await ctx.db.get("tenants", tourist.tenantId))!;
      await ctx.db.patch("profiles", id, { tenantId: await ctx.db.insert("tenants", { ...town, slug: "other-town" }) });
    });
    expect((await lead(root)).accounts).toEqual([]);
    await t.run((ctx) => ctx.db.patch("profiles", id, { tenantId: tourist.tenantId, deletedAt: Date.now() }));
    expect((await lead(root)).accounts).toEqual([]);
  });
});
