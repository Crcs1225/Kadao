import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

it("restricts platform health to super admins and reports setup, pauses, and invalid queues separately", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const args = { onDate: localDate(Date.now()) };
  await expect(t.query(api.admin.platformHealth, args)).rejects.toThrow(/not_signed_in/);
  await expect(admin.query(api.admin.platformHealth, args)).rejects.toThrow(/forbidden/);

  const profile = (await admin.query(api.me.profile, {}))!;
  await t.run(async (ctx) => {
    await ctx.db.patch("profiles", profile._id, { roles: ["admin", "super_admin"], activeRole: "super_admin" });
    const terminal = (await ctx.db.query("terminals").first())!;
    const queue = (await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) =>
      q.eq("terminalId", terminal._id).eq("rotation", "ride")).unique())!;
    await ctx.db.delete("queues", queue._id);
    await ctx.db.patch("tenants", terminal.tenantId, { services: { rides: true, stays: true, restaurants: false, guides: true, tours: true } });
  });

  const result = await admin.query(api.admin.platformHealth, args);
  const statuses = Object.fromEntries(result.checks.map((check) => [check.id, check.status]));
  expect(statuses).toMatchObject({ settings: "ready", fares: "ready", dispatch: "failed", restaurants: "paused", payments: "setup" });

  await t.run(async (ctx) => {
    for (const row of await ctx.db.query("settingsVersions").take(20)) await ctx.db.delete("settingsVersions", row._id);
    for (const row of await ctx.db.query("fareTables").take(20)) await ctx.db.delete("fareTables", row._id);
    const terminal = (await ctx.db.query("terminals").first())!;
    await ctx.db.delete("terminals", terminal._id);
  });
  const missing = await admin.query(api.admin.platformHealth, args);
  expect(Object.fromEntries(missing.checks.map((check) => [check.id, check.status])))
    .toMatchObject({ settings: "setup", fees: "setup", fares: "setup", dispatch: "setup", restaurants: "paused" });
});
