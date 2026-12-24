import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";

const ROLES = ["tourist", "driver", "guide", "resort", "restaurant"] as const;
const password = (role: string) => `Review-${role}-2026`;
const setup = (t: TestBackend, suffix = "") =>
  t.mutation(internal.reviewAccounts.setup, { accounts: ROLES.map((role) => ({ role, password: password(role) + suffix })) });
const signIn = (t: TestBackend, role: string, suffix = "") =>
  t.mutation(api.auth.signInWithUsernamePassword, { username: `google_review_${role}`, password: password(role) + suffix });
const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const firstPage = { numItems: 50, cursor: null };

describe("app store reviewer accounts", () => {
  it("signs every role in with a username and password, straight to its own screens", async () => {
    const t = await seededBackend();
    await setup(t);
    for (const role of ROLES) {
      const me = await (await signInAs(t, `google_review_${role}`, password(role))).query(api.me.profile, {});
      expect(me).toMatchObject({ activeRole: role, roles: [role], tenantSlug: "store-review", suspended: false });
      expect(me?.onboardingPending ?? false).toBe(false);
    }
  });

  it("keeps the samples out of Bolinao and Bolinao's businesses out of the review town", async () => {
    const t = await seededBackend();
    await setup(t);
    const names = async (tenantSlug: string) => {
      const stays = await t.query(api.catalog.resortDirectory, { tenantSlug, onDate: today, paginationOpts: firstPage });
      return stays.page.map((s) => s.name);
    };
    expect(await names("bolinao")).not.toContain("Sample Beach Resort");
    expect(await names("store-review")).toEqual(["Sample Beach Resort"]);
    const spots = async (tenantSlug: string) => (await t.query(api.catalog.spots, { tenantSlug })).map((s) => s.slug).sort();
    expect(await spots("store-review")).toEqual(await spots("bolinao"));
    expect(await t.query(api.catalog.launchStatus, { tenantSlug: "store-review" })).toMatchObject({ tenantReady: true, settingsReady: false });
  });

  it("running it again changes the passwords and turns accounts back on, and adds nothing twice", async () => {
    const t = await seededBackend();
    expect((await setup(t)).every((a) => a.created)).toBe(true);
    const count = () => t.run(async (ctx) => {
      const town = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", "store-review")).unique())!;
      const rows = await Promise.all((["profiles", "resorts", "rooms", "restaurants", "menuItems", "drivers", "guides", "destinations"] as const)
        .map(async (table) => (await ctx.db.query(table).collect()).filter((r) => r.tenantId === town._id).length));
      return rows;
    });
    const before = await count();
    expect(await t.mutation(internal.reviewAccounts.suspend, {})).toBe(5);
    const driver = await signInAs(t, "google_review_driver", password("driver"));
    expect((await driver.query(api.me.profile, {}))?.suspended).toBe(true);

    expect((await setup(t, "-new")).some((a) => a.created)).toBe(false);
    expect(await count()).toEqual(before);
    expect((await signIn(t, "driver")).status).toBe("error");
    expect((await signIn(t, "driver", "-new")).status).toBe("complete");
    expect((await driver.query(api.me.profile, {}))?.suspended).toBe(false);
  });

  it("one account can hold several roles and switch between them, until setup runs without them", async () => {
    const t = await seededBackend();
    const again = (alsoRoles?: ("tourist" | "restaurant")[]) => t.mutation(internal.reviewAccounts.setup, { accounts: [{ role: "resort", password: password("resort"), alsoRoles }] });
    await again(["tourist", "restaurant"]);
    const owner = await signInAs(t, "google_review_resort", password("resort"));
    for (const role of ["tourist", "restaurant", "resort"] as const) {
      await owner.mutation(api.me.switchRole, { role });
      expect(await owner.query(api.me.profile, {})).toMatchObject({ activeRole: role, roles: ["resort", "tourist", "restaurant"] });
    }
    await again();
    expect((await (await signInAs(t, "google_review_resort", password("resort"))).query(api.me.profile, {}))?.roles).toEqual(["resort"]);
  });

  it("never takes over an account of that name in the real town", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => {
      const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
      await ctx.db.patch("profiles", tourist._id, { username: "google_review_driver" });
    });
    await expect(setup(t)).rejects.toThrow("driver_username_taken");
  });
});
