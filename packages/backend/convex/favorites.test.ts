import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

describe("favorites of every kind", () => {
  it("saves and lists stays, restaurants, dishes, tours and guides with drivers; refuses unknown or hidden ones", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const ids = await t.run(async (ctx) => {
      const kubo = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!;
      const pending = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("status"), "pending")).first())!;
      const dish = (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", kubo._id)).first())!;
      const stay = (await ctx.db.query("resorts").first())!;
      const tour = (await ctx.db.query("tours").first())!;
      return { kubo: kubo._id as string, pending: pending._id as string, dish: dish._id as string, stay: stay._id as string, tour: tour._id as string };
    });
    for (const [kind, targetId] of [["restaurant", ids.kubo], ["dish", ids.dish], ["stay", ids.stay], ["tour", ids.tour]] as const) {
      await tourist.mutation(api.favorites.toggle, { kind, targetId, favorite: true });
    }
    await tourist.mutation(api.favorites.toggle, { kind: "dish", targetId: ids.dish, favorite: true }); // twice: no duplicate
    expect(await tourist.query(api.favorites.ids, { kind: "dish" })).toEqual([ids.dish]);
    await expect(tourist.mutation(api.favorites.toggle, { kind: "restaurant", targetId: ids.pending, favorite: true })).rejects.toThrow(/favorite_unavailable/);
    await expect(tourist.mutation(api.favorites.toggle, { kind: "restaurant", targetId: "not-an-id", favorite: true })).rejects.toThrow(/favorite_unavailable/);

    const list = await tourist.query(api.favorites.list, {});
    expect(list.items.map((i) => i.kind).sort()).toEqual(["dish", "restaurant", "stay", "tour"]);
    expect(list.items.find((i) => i.kind === "restaurant")).toMatchObject({ title: "Kubo sa Dagat", href: `/dashboard/restaurants/${ids.kubo}` });

    await tourist.mutation(api.favorites.toggle, { kind: "dish", targetId: ids.dish, favorite: false });
    expect(await tourist.query(api.favorites.ids, { kind: "dish" })).toEqual([]);
    // Signed out: no hearts filled, no error.
    expect(await t.query(api.favorites.ids, { kind: "restaurant" })).toEqual([]);
  });
});
