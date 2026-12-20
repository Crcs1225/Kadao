import resendComponent from "@convex-dev/resend/test";
import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { DAY_MS, localDate } from "./lib/time";

it("emails the guide without marketing consent and opts in only after email confirmation", async () => {
  const t = await seededBackend();
  resendComponent.register(t);
  const args = { tenantSlug: "bolinao", email: "visitor@gmail.com", marketing: false };
  await t.mutation(api.weekendGuide.request, args);
  await t.mutation(api.weekendGuide.request, args);
  const first = (await t.run((ctx) => ctx.db.query("weekendGuideLeads").first()))!;
  expect(first.marketingRequestedAt).toBeUndefined();
  expect(first.source).toBeUndefined();
  expect(await t.mutation(api.weekendGuide.manage, { token: first.token, action: "confirm" })).toBe(false);
  expect(await t.run((ctx) => ctx.db.query("emailLog").collect())).toHaveLength(1);

  await t.mutation(api.weekendGuide.request, {
    ...args, marketing: true, attribution: { source: "Facebook", medium: "social", campaign: "Weekend Guide" },
  });
  const second = (await t.run((ctx) => ctx.db.get("weekendGuideLeads", first._id)))!;
  expect(second).toMatchObject({ source: "facebook", campaign: "weekend_guide" });
  expect(second.marketingRequestedAt).toBeDefined();
  expect(second.marketingConfirmedAt).toBeUndefined();
  expect(await t.mutation(api.weekendGuide.manage, { token: second.token, action: "confirm" })).toBe(true);

  await t.mutation(api.weekendGuide.click, { tenantSlug: "bolinao", destination: "stays" });
  const admin = await signInAs(t, "admin");
  const daily = await admin.query(api.weekendGuide.metrics, { since: localDate(Date.now() - DAY_MS) });
  expect(daily).toMatchObject({ leads: 1, confirmed: 1, clicks: [{ destination: "stays", count: 1 }, { count: 0 }, { count: 0 }] });

  await t.run((ctx) => ctx.db.patch("weekendGuideLeads", first._id, { attributionExpiresAt: Date.now() - 1 }));
  await t.mutation(internal.weekendGuide.purge, {});
  const withoutAttribution = (await t.run((ctx) => ctx.db.get("weekendGuideLeads", first._id)))!;
  expect(withoutAttribution.marketingConfirmedAt).toBeDefined();
  expect(withoutAttribution.source).toBeUndefined();

  expect(await t.mutation(api.weekendGuide.manage, { token: second.token, action: "remove" })).toBe(true);
  expect(await t.run((ctx) => ctx.db.get("weekendGuideLeads", first._id))).toBeNull();
});

it("purges expired guide contacts", async () => {
  const t = await seededBackend();
  resendComponent.register(t);
  await t.mutation(api.weekendGuide.request, { tenantSlug: "bolinao", email: "visitor@gmail.com", marketing: false });
  const row = (await t.run((ctx) => ctx.db.query("weekendGuideLeads").first()))!;
  await t.run((ctx) => ctx.db.patch("weekendGuideLeads", row._id, { expiresAt: Date.now() - 1 }));
  await t.mutation(internal.weekendGuide.purge, {});
  expect(await t.run((ctx) => ctx.db.query("weekendGuideLeads").first())).toBeNull();
});
