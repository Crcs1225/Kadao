import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api } from "./_generated/api";

/** Account deletion (app store rules, Data Privacy Act): erase personal details, keep anonymised records. */
describe("account deletion", () => {
  it("erases the tourist's details and unlinks the sign-in; signing in again starts a new, empty account", async () => {
    const t = await seededBackend();
    const me = await signUpTourist(t, "delete.me@example.com");
    await me.mutation(api.me.updateDetails, { name: "Dana Cruz", phone: "09171234567", birthday: null, address: { street: "1 Rizal St", city: "Bolinao", province: "Pangasinan" }, emergencyContact: null });
    const before = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "delete.me@example.com")).unique()))!;
    await t.run((ctx) => ctx.db.insert("notifications", { tenantId: before.tenantId, profileId: before._id, type: "system", title: "Hi", body: "Welcome", bookingId: null, read: false }));
    expect(await me.query(api.me.deletionCheck, {})).toEqual({ blocker: null, credit: 0 });

    await expect(me.mutation(api.me.deleteAccount, { confirm: "DELETE" })).resolves.toBeNull();
    const after = (await t.run((ctx) => ctx.db.get("profiles", before._id)))!;
    expect(after).toMatchObject({ name: "Deleted account", phone: null, userId: null, suspended: true, username: `deleted:${before._id}` });
    expect(after.address).toBeUndefined();
    expect(after.deletedAt).toBeTypeOf("number");
    expect(await t.run((ctx) => ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", before._id)).collect())).toHaveLength(0);
    const log = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).map((x) => x.action));
    expect(log).toContain("account.deleted");

    // The same sign-in now gets a fresh tourist profile with none of the old details.
    const fresh = await me.mutation(api.me.ensureProfile, {});
    expect(fresh).not.toBe(before._id);
    expect(await me.query(api.me.details, {})).toMatchObject({ phone: null, address: null });
  });

  it("is refused for staff accounts, while credit is left and without the confirmation word", async () => {
    const t = await seededBackend();
    const driver = await signInAs(t, "driver01");
    expect((await driver.query(api.me.deletionCheck, {})).blocker).toBe("account_needs_staff");
    await expect(driver.mutation(api.me.deleteAccount, { confirm: "DELETE" })).rejects.toThrow(/account_needs_staff/);

    const me = await signUpTourist(t, "has.credit@example.com");
    const p = (await t.run((ctx) => ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "has.credit@example.com")).unique()))!;
    await t.run((ctx) => ctx.db.insert("ledgerEntries", { tenantId: p.tenantId, profileId: p._id, kind: "credit_cancellation", amount: 5000, ref: "ride", balanceAfter: 5000 }));
    expect(await me.query(api.me.deletionCheck, {})).toEqual({ blocker: "account_has_credit", credit: 5000 });
    await expect(me.mutation(api.me.deleteAccount, { confirm: "DELETE" })).rejects.toThrow(/account_has_credit/);
    // @ts-expect-error the confirmation word is required
    await expect(me.mutation(api.me.deleteAccount, { confirm: "yes" })).rejects.toThrow();
  });

  it("is not blocked by promo credit, which cannot be cashed out", async () => {
    const t = await seededBackend();
    const me = await signUpTourist(t, "has.promo@example.com");
    await (await signInAs(t, "admin")).mutation(api.refunds.issuePromoCredit, { account: "has.promo@example.com", amount: 5000, reason: "Welcome" });
    expect(await me.query(api.me.deletionCheck, {})).toEqual({ blocker: null, credit: 5000 });
    await me.mutation(api.me.deleteAccount, { confirm: "DELETE" });
  });
});

describe("download my data", () => {
  it("exports the person's own details and records, without internal fields", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const data = await tourist.query(api.me.exportData, {});
    expect(data.account).toMatchObject({ username: "tourist", roles: expect.arrayContaining(["tourist"]) });
    expect(Array.isArray(data.rides)).toBe(true);
    const text = JSON.stringify(data);
    expect(text).not.toMatch(/"touristId"|"tenantId"|"clerkTokenIdentifier"|"uploadBudget"/);
  });
});
