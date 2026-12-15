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
  for (const route of ["/", "/discover", "/resorts", "/restaurants", "/guides", "/about", "/terms", "/privacy", "/refunds", "/contact", "/delete-account", "/sign-in"]) await fits(page, route);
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

/** The page may still be hydrating: tap until the menu opens (once open, the button behind it is covered). */
async function openMenu(page: Page, menu: ReturnType<Page["locator"]>) {
  await expect(async () => {
    if (await menu.isVisible()) return;
    await page.getByRole("button", { name: "Open menu" }).tap({ timeout: 2_000 });
    await expect(menu).toBeVisible({ timeout: 2_000 });
  }).toPass();
}

test("a page opened from the phone menu can be used", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  const menu = page.locator("[data-drawer]:visible");
  await openMenu(page, menu);
  await menu.getByRole("link", { name: "Sign in" }).tap();
  await page.waitForURL(/\/sign-in/);
  // The menu of the page left behind must not block this one.
  await page.locator("input:visible").first().tap({ timeout: 10_000 });
  await expect(page.locator("[role=dialog]:visible")).toHaveCount(0);
});

test("the phone menu closes for a link on the same page", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  const menu = page.locator("[data-drawer]:visible");
  await openMenu(page, menu);
  await menu.getByRole("link", { name: "Get the app" }).tap();
  await expect(page.locator("[role=dialog]:visible")).toHaveCount(0);
});

// Google Play opens this page signed out: it must never ask for a sign-in.
test("the account deletion page is public", async ({ page }) => {
  await page.goto("/delete-account");
  await expect(page.getByRole("heading", { level: 1, name: "Delete your account" })).toBeVisible();
});
