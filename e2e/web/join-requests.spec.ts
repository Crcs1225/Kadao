import { expect, test } from "@playwright/test";

import { anonymous, api, signIn } from "../lib/convex";
import { STAFF_PASSWORD, TENANT } from "../lib/env";
import { signedInPage } from "./pages";

/** A tourist asks to drive: the super admin gives the role from the request, and the tourist is told the next step. */
test("a super admin gives the driver role from a join request", async ({ browser }, info) => {
  test.skip(!STAFF_PASSWORD, "Set KADAO_E2E_STAFF_PASSWORD to sign in as staff.");
  const [tourist, root] = [await signIn("tourist"), await signIn("superadmin")];
  const phone = (await tourist.query(api.me.details, {}))?.phone ?? "";
  test.skip(!phone, "The demo tourist has no mobile number on staging");
  const profile = (await tourist.query(api.me.profile, {}))!;
  const before = profile.roles.filter((r) => r !== "driver");
  const detail = () => root.query(api.adminUsers.detail, { profileId: profile._id });
  const setRoles = async (roles: typeof before) => { await root.mutation(api.adminUsers.setRoles, { profileId: profile._id, roles, expected: (await detail())!.roles }); };
  const name = `Staging Driver ${Date.now() % 100_000}`;
  const mine = async () => {
    const rows = [];
    for (const status of ["new", "contacted"] as const) rows.push(...(await root.query(api.partnerLeads.list, { status, paginationOpts: { numItems: 25, cursor: null } })).page);
    return rows.filter((l) => l.accounts.some((a) => a.id === profile._id));
  };
  // Left over from a run that stopped halfway.
  for (const l of await mine()) await root.mutation(api.partnerLeads.update, { leadId: l._id, status: "declined", note: "Staging test" });
  if (profile.roles.includes("driver")) await setRoles(before);

  const visitor = anonymous();
  const { siteKey } = await visitor.query(api.botCheck.config, {});
  if (siteKey) await visitor.action(api.botCheck.verify, { purpose: "request_access", who: phone, token: "XXXX.DUMMY.TOKEN.XXXX" });
  await visitor.mutation(api.partnerLeads.submit, { tenantSlug: TENANT, kind: "driver", name, phone, message: "Staging test" });

  const page = await signedInPage(browser, "superadmin");
  try {
    await page.goto("/admin/leads");
    const card = page.getByRole("listitem").filter({ hasText: name }).first();
    await expect(card.getByText("Already on Kadao")).toBeVisible();
    await expect(card.getByText(/Same mobile number/)).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await info.attach("request-desktop", { body: await page.screenshot(), contentType: "image/png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await card.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await info.attach("request-phone", { body: await page.screenshot(), contentType: "image/png" });
    await card.getByRole("button", { name: "Give driver role" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(/make sure this account is really theirs/)).toBeVisible();
    await info.attach("dialog-phone", { body: await page.screenshot(), contentType: "image/png" });
    await dialog.getByRole("button", { name: "Give driver role" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(name)).toBeHidden();

    expect((await detail())!.roles).toContain("driver");
    const [notice] = await tourist.query(api.notifications.mine, {});
    expect(notice).toMatchObject({ title: "Next step: send your driver papers", partnerForm: "driver" });
    const done = await root.query(api.partnerLeads.list, { status: "account_created", paginationOpts: { numItems: 25, cursor: null } });
    expect(done.page.some((l) => l.name === name)).toBe(true);

    const updates = await signedInPage(browser, "tourist");
    await updates.goto("/dashboard/updates");
    await expect(updates.getByRole("link", { name: "Fill in the driver form" }).first()).toBeVisible();
    await info.attach("tourist-updates", { body: await updates.screenshot(), contentType: "image/png" });
    await updates.close();
  } finally {
    await page.close();
    if ((await detail())!.roles.includes("driver")) await setRoles(before);
    for (const l of await mine()) await root.mutation(api.partnerLeads.update, { leadId: l._id, status: "declined", note: "Staging test" });
  }
});
