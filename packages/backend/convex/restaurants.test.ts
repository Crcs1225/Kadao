import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

const TENANT = { tenantSlug: "bolinao" };
const dish = { name: "Kinilaw", description: "Fresh fish in vinegar", category: "Starters", price: 26000, serves: 2, available: true };

it("TC-P2-12-01 lists only approved restaurants, with their menus and price range", async () => {
  const t = await seededBackend();
  const list = (await t.query(api.restaurants.list, { ...TENANT, paginationOpts: { numItems: 24, cursor: null } })).page;
  expect(list.map((r) => r.name).sort()).toEqual(["Bolinao Bay Pavilion", "Kubo sa Dagat", "Lighthouse Grill"]);
  const kubo = list.find((r) => r.name === "Kubo sa Dagat")!;
  expect(kubo).toMatchObject({ dishes: 8, priceRange: { min: 6000, max: 165000 }, acceptsPreorders: true });

  const menu = await t.query(api.restaurants.get, { ...TENANT, restaurantId: kubo._id });
  expect(menu?.menu[0]?.category).toBe("Mains");
  expect(menu?.menu.every((i) => i.orderable)).toBe(true);

  const pending = await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("status"), "pending")).first())!._id);
  expect(await t.query(api.restaurants.get, { ...TENANT, restaurantId: pending })).toBeNull();
  expect(await t.query(api.restaurants.get, { ...TENANT, restaurantId: "not-an-id" })).toBeNull();
});

it("TC-P2-12-02 an unavailable dish is shown but not orderable", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  const mine = (await owner.query(api.restaurants.mine, {}))!;
  const item = mine.menu.find((i) => i.name === "Halo-halo")!;
  await owner.mutation(api.restaurants.saveMenuItem, { itemId: item._id, name: item.name, description: item.description, category: item.category, price: item.price, serves: item.serves, available: false });
  const menu = await t.query(api.restaurants.get, { ...TENANT, restaurantId: mine.restaurant._id });
  expect(menu?.menu.find((i) => i.name === "Halo-halo")).toMatchObject({ available: false, orderable: false });
  const list = (await t.query(api.restaurants.list, { ...TENANT, paginationOpts: { numItems: 24, cursor: null } })).page;
  expect(list.find((r) => r.name === "Kubo sa Dagat")?.dishes).toBe(7);
});

it("TC-P2-12-03 an owner manages only their own menu", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  const otherItem = await t.run(async (ctx) => {
    const grill = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Lighthouse Grill")).first())!;
    return (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", grill._id)).first())!._id;
  });
  await expect(owner.mutation(api.restaurants.saveMenuItem, { itemId: otherItem, ...dish })).rejects.toThrow(/menu_item_not_found/);
  await expect(owner.mutation(api.restaurants.removeMenuItem, { itemId: otherItem })).rejects.toThrow(/menu_item_not_found/);
  await expect(owner.mutation(api.restaurants.setMenuItemPhoto, { itemId: otherItem, photoId: null })).rejects.toThrow(/menu_item_not_found/);

  const tourist = await signInAs(t, "tourist");
  await expect(tourist.mutation(api.restaurants.saveMenuItem, dish)).rejects.toThrow(/forbidden/);
  const resortOwner = await signInAs(t, "resort");
  await expect(resortOwner.query(api.restaurants.mine, {})).rejects.toThrow(/forbidden/);
});

it("validates dishes and keeps prices in whole centavos", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  await expect(owner.mutation(api.restaurants.saveMenuItem, { ...dish, price: 99.5 })).rejects.toThrow(/invalid_menu_item/);
  await expect(owner.mutation(api.restaurants.saveMenuItem, { ...dish, category: "Pizza" })).rejects.toThrow(/invalid_menu_item/);
  const id = await owner.mutation(api.restaurants.saveMenuItem, { ...dish, name: "  Kinilaw  " });
  const mine = (await owner.query(api.restaurants.mine, {}))!;
  expect(mine.menu.find((i) => i._id === id)).toMatchObject({ name: "Kinilaw", category: "Starters", price: 26000 });
  await owner.mutation(api.restaurants.removeMenuItem, { itemId: id });
  expect((await owner.query(api.restaurants.mine, {}))!.menu.some((i) => i._id === id)).toBe(false);
});

it("a new owner creates a listing that stays hidden until the admin approves it", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  await expect(owner.mutation(api.restaurants.create, { name: "Second place", description: "", cuisine: "Cafe", address: "Poblacion", openingHours: "7 AM - 5 PM", phone: null })).rejects.toThrow(/restaurant_exists/);

  // A fresh restaurant account with no listing yet.
  await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "restaurant")).unique())!;
    const r = (await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", p._id)).first())!;
    await ctx.db.patch("restaurants", r._id, { ownerId: null });
  });
  expect(await owner.query(api.restaurants.mine, {})).toBeNull();
  await expect(owner.mutation(api.restaurants.create, { name: "X", description: "", cuisine: "Cafe", address: "Poblacion", openingHours: "7 AM - 5 PM", phone: null })).rejects.toThrow(/invalid_restaurant/);
  const id = await owner.mutation(api.restaurants.create, { name: "Bolinao Bean Cafe", description: "Coffee", cuisine: "Cafe", address: "Poblacion", openingHours: "7 AM - 5 PM", phone: "0917 123 4567" });
  expect((await owner.query(api.restaurants.mine, {}))!.restaurant).toMatchObject({ status: "pending", acceptsPreorders: false });
  expect(((await t.query(api.restaurants.list, { ...TENANT, paginationOpts: { numItems: 24, cursor: null } })).page).some((r) => r._id === id)).toBe(false);

  const admin = await signInAs(t, "admin");
  await expect(owner.mutation(api.restaurants.setStatus, { restaurantId: id, status: "approved" })).rejects.toThrow(/forbidden/);
  await admin.mutation(api.restaurants.setStatus, { restaurantId: id, status: "approved" });
  expect(((await t.query(api.restaurants.list, { ...TENANT, paginationOpts: { numItems: 24, cursor: null } })).page).some((r) => r._id === id)).toBe(true);
  const log = await admin.query(api.activity.page, { paginationOpts: { numItems: 5, cursor: null }, entity: "restaurants" });
  expect(log.page[0]).toMatchObject({ action: "restaurant.set_status", detail: "pending -> approved" });
  expect((await admin.query(api.restaurants.adminList, {})).find((r) => r._id === id)).toMatchObject({ status: "approved", owner: { name: "Demo Restaurant Owner" } });
});

it("pages the restaurant list and filters it on the server", async () => {
  const t = await seededBackend();
  const page = (extra: object, numItems = 24, cursor: string | null = null) => t.query(api.restaurants.list, { ...TENANT, paginationOpts: { numItems, cursor }, ...extra });
  const first = await page({}, 2);
  expect(first.page).toHaveLength(2);
  expect(first.isDone).toBe(false);
  const rest = await page({}, 2, first.continueCursor);
  expect([...first.page, ...rest.page].map((r) => r.name).sort()).toEqual(["Bolinao Bay Pavilion", "Kubo sa Dagat", "Lighthouse Grill"]);
  expect((await page({ method: "delivery" })).page.map((r) => r.name)).toEqual(["Kubo sa Dagat"]);
  expect((await page({ service: "event" })).page.map((r) => r.name).sort()).toEqual(["Bolinao Bay Pavilion", "Kubo sa Dagat"]);
  expect((await page({ q: "desserts" })).page.map((r) => r.name).sort()).toEqual(["Bolinao Bay Pavilion", "Kubo sa Dagat"]);
  expect((await page({ q: "lighthouse" })).page.map((r) => r.name)).toEqual(["Lighthouse Grill"]);
});

it("pages and filters the admin restaurant directory within the tenant", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const first = await admin.query(api.restaurants.adminPage, { status: "approved", paginationOpts: { numItems: 1, cursor: null } });
  expect(first.page).toHaveLength(1);
  expect(first.isDone).toBe(false);
  const rest = await admin.query(api.restaurants.adminPage, { status: "approved", paginationOpts: { numItems: 10, cursor: first.continueCursor } });
  expect([...first.page, ...rest.page].map((r) => r.name).sort()).toEqual(["Bolinao Bay Pavilion", "Kubo sa Dagat", "Lighthouse Grill"]);
  const search = await admin.query(api.restaurants.adminPage, { search: "  LIGHTHOUSE  ", paginationOpts: { numItems: 20, cursor: null } });
  expect(search.page.map((r) => r.name)).toEqual(["Lighthouse Grill"]);
  await expect(t.query(api.restaurants.adminPage, { paginationOpts: { numItems: 10, cursor: null } })).rejects.toThrow(/not_signed_in/);
});

it("finds a restaurant far down the admin list on the first page of a search, and hides it from tourists", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const id = await t.run(async (ctx) => {
    const { _id, _creationTime, ownerId, ...base } = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!;
    void _id; void _creationTime;
    for (let i = 0; i < 45; i++) await ctx.db.insert("restaurants", { ...base, ownerId: null, name: `Test Eatery ${i}` });
    return await ctx.db.insert("restaurants", { ...base, ownerId, name: "Kadao Resto" });
  });
  const page = (extra: object, cursor: string | null = null) => admin.query(api.restaurants.adminPage, { ...extra, paginationOpts: { numItems: 10, cursor } });

  const found = await page({ search: "kadao" });
  expect(found.page.map((r) => r._id)).toEqual([id]);
  expect(found.isDone).toBe(true);
  expect((await page({ ownership: "owned" })).page.map((r) => r._id)).toContain(id);
  expect((await page({ search: "demo restaurant owner" })).page.map((r) => r._id)).toContain(id);

  const names: string[] = [];
  for (let cursor: string | null = null, done = false; !done;) {
    const result: Awaited<ReturnType<typeof page>> = await page({ search: "test eatery" }, cursor);
    names.push(...result.page.map((r) => r.name));
    cursor = result.continueCursor;
    done = result.isDone;
  }
  expect(names).toHaveLength(45);
  expect(new Set(names).size).toBe(45);

  await admin.mutation(api.restaurants.setStatus, { restaurantId: id, status: "suspended" });
  expect(await t.query(api.restaurants.get, { ...TENANT, restaurantId: id })).toBeNull();
  expect((await t.query(api.restaurants.list, { ...TENANT, q: "kadao", paginationOpts: { numItems: 24, cursor: null } })).page).toEqual([]);
  expect((await page({ search: "kadao", status: "suspended" })).page.map((r) => r._id)).toEqual([id]);
});

it("opens the admin resort and restaurant lists before the town's first settings are published", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  await t.run(async (ctx) => { for (const doc of await ctx.db.query("settingsVersions").collect()) await ctx.db.delete("settingsVersions", doc._id); });
  const restaurants = await admin.query(api.restaurants.adminPage, { paginationOpts: { numItems: 5, cursor: null } });
  expect(restaurants.page.length).toBeGreaterThan(0);
  expect(restaurants.page[0]!.strikeDays).toBe(30);
  const resorts = await admin.query(api.adminPartners.resortPage, { onDate: "2026-12-14", paginationOpts: { numItems: 5, cursor: null } });
  expect(resorts.page.length).toBeGreaterThan(0);
});
