import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

it("filters booking history across cursor pages and excludes other accounts", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const profile = await tourist.query(api.me.profile, {});
  const ids = await t.run(async (ctx) => {
    const owner = await ctx.db.get("profiles", profile!._id);
    const terminal = await ctx.db.query("terminals").first();
    const another = await ctx.db.query("profiles").filter((q) => q.neq(q.field("_id"), owner!._id)).first();
    const base = {
      tenantId: owner!.tenantId, touristId: owner!._id, terminalId: terminal!._id,
      pickup: "Terminal", destinationSlug: null, tourId: null, driverId: null,
      quote: { fare: 10000, bookingFee: 500, deposit: 0, total: 10500, driverShare: 10000, platformShare: 500, fareTableVersion: 1, settingsVersion: 1 },
    };
    const older = await ctx.db.insert("bookings", { ...base, status: "completed", kind: "ride", tripCode: "OLDER" });
    await ctx.db.insert("bookings", { ...base, status: "completed", kind: "tour", tripCode: "TOUR" });
    const newer = await ctx.db.insert("bookings", { ...base, status: "completed", kind: "ride", tripCode: "NEWER" });
    await ctx.db.insert("bookings", { ...base, touristId: another!._id, status: "completed", kind: "ride", tripCode: "OTHER" });
    await ctx.db.insert("bookings", { ...base, status: "offering", kind: "ride", tripCode: "ACTIVE" });
    return { older, newer };
  });

  const filter = { status: "completed", kind: "ride" } as const;
  const first = await tourist.query(api.bookings.history, { ...filter, paginationOpts: { numItems: 1, cursor: null } });
  const next = await tourist.query(api.bookings.history, { ...filter, paginationOpts: { numItems: 1, cursor: first.continueCursor } });
  expect(first.page.map((row) => row._id)).toEqual([ids.newer]);
  expect(next.page.map((row) => row._id)).toEqual([ids.older]);
});
