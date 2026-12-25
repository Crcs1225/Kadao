import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

/** ADR 0010: every screen gives one answer to "can a customer see and book this?". */
const TENANT = { tenantSlug: "bolinao" };
const PAGE = { paginationOpts: { numItems: 24, cursor: null } };

it("a restaurant whose owner is suspended stays visible and offers nothing to order", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const kubo = (await t.query(api.restaurants.list, { ...TENANT, ...PAGE })).page.find((r) => r.name === "Kubo sa Dagat")!;
  expect(kubo.methods.length).toBeGreaterThan(0);
  await tourist.mutation(api.favorites.toggle, { kind: "restaurant", targetId: kubo._id, favorite: true });
  await t.run(async (ctx) => ctx.db.patch("profiles", (await ctx.db.get("restaurants", kubo._id))!.ownerId!, { suspended: true }));

  const page = (await t.query(api.restaurants.get, { ...TENANT, restaurantId: kubo._id }))!;
  expect(page).toMatchObject({ methods: [], acceptsPreorders: false, acceptsEvents: false });
  expect(page.menu.length).toBeGreaterThan(0);
  expect(page.menu.some((dish) => dish.orderable)).toBe(false);
  expect((await t.query(api.restaurants.list, { ...TENANT, ...PAGE })).page.map((r) => r._id)).toContain(kubo._id);
  expect((await t.query(api.restaurants.list, { ...TENANT, ...PAGE, service: "preorder" })).page.map((r) => r._id)).not.toContain(kubo._id);
  expect((await tourist.query(api.favorites.list, {})).items.map((i) => i.targetId)).toContain(kubo._id);
});

it("a guide who is hidden or suspended leaves the directory, their page, favorites and shared links together", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const guide = (await t.query(api.guides.directory, { ...TENANT, ...PAGE })).page[0]!;
  await tourist.mutation(api.favorites.toggle, { kind: "guide", targetId: guide._id, favorite: true });
  const profileId = await t.run(async (ctx) => (await ctx.db.get("guides", guide._id))!.profileId);
  let visitor = 0;
  const seenIn = async () => {
    const before = (await admin.query(api.shares.summary, { days: 7 })).total;
    await t.mutation(api.shares.visit, { ...TENANT, kind: "guide", listingId: guide._id, visitor: `visitor${String(visitor++).padStart(12, "0")}` });
    return {
      directory: (await t.query(api.guides.directory, { ...TENANT, ...PAGE })).page.some((g) => g._id === guide._id),
      page: (await t.query(api.guides.get, { guideId: guide._id, onDate: "2026-12-25" })) !== null,
      favorites: (await tourist.query(api.favorites.list, {})).items.some((i) => i.targetId === guide._id),
      shared: (await admin.query(api.shares.summary, { days: 7 })).total > before,
    };
  };
  const everywhere = { directory: true, page: true, favorites: true, shared: true };
  const nowhere = { directory: false, page: false, favorites: false, shared: false };

  expect(await seenIn()).toEqual(everywhere);
  await t.run((ctx) => ctx.db.patch("guides", guide._id, { visible: false }));
  expect(await seenIn()).toEqual(nowhere);
  await t.run((ctx) => ctx.db.patch("guides", guide._id, { visible: true }));
  await t.run((ctx) => ctx.db.patch("profiles", profileId, { suspended: true }));
  expect(await seenIn()).toEqual(nowhere);
  // The admin's report still names the guide: the listing is hidden, not removed.
  expect((await admin.query(api.shares.summary, { days: 7 })).listings.find((l) => l.listingId === guide._id)?.name).toBe(guide.name);
});
