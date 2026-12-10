import { expect, test } from "@playwright/test";

import { signedInPage, unavailable } from "./pages";

/**
 * The open map (features/maps/base-map.ts). MapLibre draws map data and lines in a worker file that the build
 * must publish; when it is missing the page looks fine but only the pins show. Places are chosen on the map.
 */
test("the ride map loads its worker and lets the tourist choose a place", async ({ browser }) => {
  const why = await unavailable("tourist");
  test.skip(why !== null, why ?? "");
  const page = await signedInPage(browser, "tourist");
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && /worker/i.test(m.text())) problems.push(m.text()); });
  const worker = page.waitForResponse((r) => /maplibre-gl-worker.*\.mjs/.test(r.url()), { timeout: 45_000 }).catch(() => null);

  await page.goto("/dashboard/book");
  await page.getByRole("button", { name: "Browse map" }).click();
  const map = page.getByRole("region", { name: "Map of Bolinao ride places" });
  await expect(map.or(page.getByText("The map needs WebGL")).first()).toBeVisible({ timeout: 30_000 });
  test.skip(!(await map.isVisible()), "This browser has no WebGL");

  expect((await worker)?.status(), "the map worker is published").toBe(200);
  await page.getByPlaceholder("Search for a market, landmark, or resort").fill("Patar Beach");
  const pin = map.getByRole("button", { name: "Patar Beach" });
  await pin.focus();
  await page.keyboard.press("Enter");
  await map.getByRole("button", { name: "Use as drop-off" }).click();
  await expect(map.getByRole("button", { name: "Drop-off: Patar Beach" })).toBeVisible();
  expect(problems).toEqual([]);
  await page.close();
});
