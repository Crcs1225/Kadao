import { test, type Page } from "@playwright/test";

import { anonymous, api } from "../lib/convex";
import { manilaDate, TENANT } from "../lib/env";
import { ADMIN_ALSO_OPENS, PUBLIC_ROUTES, REDIRECTS, ROUTES_BY_ACCOUNT } from "../lib/routes";
import { expectPageWorks, signedInPage, unavailable } from "./pages";

/** Every page of the web app, opened in a browser by the account that uses it. */

test.describe("public pages", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`${route} works`, async ({ page }) => {
      await expectPageWorks(page, route, { landOn: REDIRECTS.get(route) });
    });
  }

  test("a resort, a restaurant and a guide page work", async ({ page }) => {
    const visitor = anonymous();
    const [resorts, restaurants, guides] = await Promise.all([
      visitor.query(api.catalog.resorts, { tenantSlug: TENANT, onDate: manilaDate() }),
      visitor.query(api.restaurants.list, { tenantSlug: TENANT, paginationOpts: { numItems: 5, cursor: null } }).then((page) => page.page),
      visitor.query(api.guides.list, { tenantSlug: TENANT, onDate: manilaDate() }),
    ]);
    const first = <T>(rows: T[] | null | undefined, what: string) => {
      if (!rows?.length) throw new Error(`No ${what} listed on staging`);
      return rows[0]!;
    };
    await expectPageWorks(page, `/resorts/${first(resorts, "resorts")._id}`);
    await expectPageWorks(page, `/restaurants/${first(restaurants, "restaurants")._id}`);
    await expectPageWorks(page, `/guides/${first(guides, "guides")._id}`);
  });

  test("signed-in areas send visitors to sign in", async ({ page }) => {
    for (const area of ["/dashboard", "/admin", "/driver", "/resort"]) {
      await page.goto(area);
      await page.waitForURL(/\/sign-in/);
    }
  });
});

for (const [username, routes] of ROUTES_BY_ACCOUNT) {
  test.describe(`${username} pages`, () => {
    // One sign-in per account (per worker); a failing page does not stop the others.
    let page: Page | undefined;
    let reason: string | null = null;

    test.beforeAll(async ({ browser }) => {
      reason = await unavailable(username);
      if (!reason) page = await signedInPage(browser, username);
    });
    test.afterAll(async () => page?.close());

    for (const route of username === "superadmin" ? [...routes, ...ADMIN_ALSO_OPENS] : routes) {
      test(`${route} works`, async () => {
        test.skip(!page, reason ?? `${username} could not sign in`);
        // A page that only forwards must end where it points (and wait for it: it may forward after loading).
        const target = REDIRECTS.get(route);
        if (target) await page!.waitForURL((url) => url.pathname === target, { timeout: 30_000 }).catch(() => undefined);
        await expectPageWorks(page!, route, { stay: route !== "/console", landOn: target });
      });
    }
  });
}
