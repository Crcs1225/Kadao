import { devices, expect, test, type Page } from "@playwright/test";

import { signedInPage } from "./pages";

/** Most tourists and drivers open the website on a phone: no page may scroll sideways. */
const { viewport, userAgent, isMobile, hasTouch } = devices["Pixel 7"];
test.use({ viewport, userAgent, isMobile, hasTouch });

async function fits(page: Page, route: string) {
  await page.goto(route, { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/^Loading\b/).first()).toBeHidden({ timeout: 30_000 });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${route} scrolls sideways`).toBeLessThanOrEqual(1);
}

test("public pages fit a phone", async ({ page }) => {
  for (const route of ["/", "/discover", "/resorts", "/restaurants", "/guides", "/about", "/terms", "/privacy", "/refunds", "/sign-in"]) await fits(page, route);
});

for (const [username, routes] of [
  ["tourist", ["/dashboard", "/dashboard/book", "/dashboard/bookings", "/dashboard/tours", "/dashboard/cash-out", "/dashboard/account"]],
  ["driver01", ["/driver", "/driver/account"]],
  ["guide01", ["/guide"]],
] as const) {
  test(`${username} pages fit a phone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, userAgent, isMobile, hasTouch });
    const page = await signedInPage({ newPage: () => context.newPage() } as never, username);
    for (const route of routes) await fits(page, route);
    await context.close();
  });
}
