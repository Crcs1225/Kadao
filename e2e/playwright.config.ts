import { defineConfig, devices } from "@playwright/test";

import { WEB_ORIGIN } from "./lib/env";

/**
 * Staging tests (kadao.vercel.app + the dev Convex deployment). Run by CI on a pull request into main,
 * or by hand: `KADAO_E2E_STAFF_PASSWORD=… npm run test:staging`. Never against production.
 *
 * - api:  whole journeys through the backend as each role (book, pay, confirm, drive, cancel).
 * - web:  every page of the web app opened in a browser as the account that uses it.
 */
export default defineConfig({
  globalSetup: "./global-setup.ts",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  // Staging is shared and the demo accounts are shared: one test at a time keeps journeys apart.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }], ["list"]] : [["list"]],
  use: {
    baseURL: WEB_ORIGIN,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 45_000,
  },
  projects: [
    { name: "api", testDir: "./api" },
    { name: "web", testDir: "./web", use: { ...devices["Desktop Chrome"] } },
  ],
});
