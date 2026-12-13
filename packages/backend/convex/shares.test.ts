import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Shared listing links (G-01, decided 2026-12-14). */

const TENANT = "bolinao";
const VISITOR = "a1b2c3d4e5f6a7b8c9d0";

async function aResort(t: Awaited<ReturnType<typeof seededBackend>>) {
  return await t.run(async (ctx) => (await ctx.db.query("resorts").first())!._id as string);
}

describe("shared links", () => {
  it("a signed-in customer gets one stable code that is not their id", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const code = await tourist.mutation(api.shares.myCode, {});
    expect(code).toMatch(/^[a-z2-9]{8}$/);
    expect(await tourist.mutation(api.shares.myCode, {})).toBe(code);
    const profile = await tourist.query(api.me.profile, {});
    expect(code).not.toContain(String(profile?._id).slice(0, 8));
    await expect(t.mutation(api.shares.myCode, {})).rejects.toThrow();
  });

  it("credits a visit to the sharer, counts an unknown code without one, and counts a visitor once a day", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const code = await tourist.mutation(api.shares.myCode, {});
    const resortId = await aResort(t);
    const base = { tenantSlug: TENANT, kind: "resort" as const, listingId: resortId, medium: "share_sheet" };
    await t.mutation(api.shares.visit, { ...base, ref: code, visitor: VISITOR });
    await t.mutation(api.shares.visit, { ...base, ref: code, visitor: VISITOR });
    await t.mutation(api.shares.visit, { ...base, ref: "nope!!", visitor: "zzzzzzzzzzzzzzzzzzzz" });
    await t.mutation(api.shares.visit, { ...base, ref: "abcdefgh", visitor: "yyyyyyyyyyyyyyyyyyyy" });
    await t.mutation(api.shares.visit, { ...base, listingId: "not-an-id", visitor: "xxxxxxxxxxxxxxxxxxxx" });
    // Share visits have their own daily cap: they never use up the listing-lead one.
    expect(await t.run((ctx) => ctx.db.query("listingLeadDays").collect())).toHaveLength(0);
    const rows = await t.run((ctx) => ctx.db.query("shareVisits").collect());
    expect(rows).toHaveLength(3);
    const profile = await tourist.query(api.me.profile, {});
    expect(rows.filter((r) => r.sharerId === profile?._id)).toHaveLength(1);
    expect(rows.filter((r) => r.sharerId === null)).toHaveLength(2);

    const admin = await signInAs(t, "admin");
    const summary = await admin.query(api.shares.summary, { days: 30 });
    expect(summary.listings[0]).toMatchObject({ listingId: resortId, visits: 3, sharers: 1 });
    expect(summary.sharers).toEqual([{ code, firstName: expect.any(String), visits: 1 }]);
    await expect(tourist.query(api.shares.summary, { days: 30 })).rejects.toThrow();

    await t.run(async (ctx) => { for (const r of rows) await ctx.db.patch("shareVisits", r._id, { at: Date.now() - 181 * 86_400_000 }); });
    await t.mutation(internal.shares.purgeOld, {});
    expect(await t.run((ctx) => ctx.db.query("shareVisits").collect())).toHaveLength(0);
  });
});
