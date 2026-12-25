import { expect, type Browser, type Page } from "@playwright/test";

import { anonymous, passwordSignIn } from "../lib/convex";
import { passwordFor, STAFF_PASSWORD, STAFF_USERNAMES } from "../lib/env";

/** Why this demo account cannot be used on this deployment, or null if it can. */
export async function unavailable(username: string): Promise<string | null> {
  if (STAFF_USERNAMES.has(username) && !STAFF_PASSWORD) return "KADAO_E2E_STAFF_PASSWORD is not set";
  const result = await passwordSignIn(anonymous(), username);
  if (result.status === "complete") return null;
  if (result.userError.error === "USER_NOT_FOUND") return `There is no ${username} demo login on this deployment (npx convex run seed:demoAccounts)`;
  throw new Error(`Sign-in as ${username} failed: ${JSON.stringify(result.userError)}`);
}

/** A browser page signed in through the real sign-in page (the staff form takes usernames). */
export async function signedInPage(browser: Browser, username: string): Promise<Page> {
  const page = await browser.newPage();
  await page.goto("/sign-in?staff=1");
  await page.getByLabel("Email or username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(passwordFor(username));
  const limited = page.getByText(/Too many attempts\. Try again in \d+ s\./);
  for (let attempt = 1; ; attempt++) {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const outcome = await Promise.race([
      page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 45_000 }).then(() => "in" as const, () => "stuck" as const),
      limited.waitFor({ timeout: 45_000 }).then(() => "limited" as const, () => "stuck" as const),
    ]);
    if (outcome !== "limited" || attempt === 3) break;
    // The demo accounts are shared by all tests: wait as long as the page says, then try again.
    const seconds = Number(/(\d+) s\./.exec((await limited.textContent()) ?? "")?.[1] ?? 15);
    await page.waitForTimeout((Math.min(seconds, 30) + 1) * 1000);
    await page.reload();
    await page.getByLabel("Email or username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(passwordFor(username));
  }
  await expect(page).not.toHaveURL(/\/sign-in/);
  return page;
}

/** Screens that mean the page broke (apps/web/src/app/error.tsx, global-error.tsx, not-found.tsx). */
const BROKEN = /This page could not load|Kadao could not load|Page not found|Something went wrong/;

/**
 * Open a page and check it really works: it answers, renders without a crash screen or an uncaught
 * error, finishes loading its data, and stays on the page (no bounce to sign-in or another area).
 */
export async function expectPageWorks(page: Page, route: string, { stay = true, landOn = route, signedIn = false }: { stay?: boolean; landOn?: string; signedIn?: boolean } = {}) {
  const crashes: string[] = [];
  const onError = (error: Error) => crashes.push(error.message);
  page.on("pageerror", onError);
  // Each page load refreshes the session (POST /auth/refresh, which rotates the refresh token). Leaving
  // before its answer arrives loses the new token, and a few lost answers in a row end the session,
  // so wait for it like a person reading the page would. Visitors have no session to refresh: waiting for them only
  // spent the whole 15 seconds on every public page.
  const refreshed = !signedIn ? null : page.waitForResponse((r) => new URL(r.url()).pathname === "/auth/refresh", { timeout: 15_000 }).catch(() => null);
  try {
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status(), `${route} answered`).toBeLessThan(400);
    // Convex data arrives over a websocket after the HTML: wait until no loading indicator is left.
    await expect(page.getByText(/^Loading\b/).first(), `${route} finished loading`).toBeHidden({ timeout: 30_000 });
    await expect(page.locator("main, body").first(), `${route} has content`).not.toBeEmpty();
    await expect(page.getByText(BROKEN).first(), `${route} shows no error screen`).toBeHidden();
    await refreshed;
    // A redirect during streaming happens in the browser a moment after the HTML: wait for it.
    if (stay) await expect.poll(() => new URL(page.url()).pathname, { message: landOn === route ? `${route} did not redirect` : `${route} forwards to ${landOn}`, timeout: 15_000 }).toBe(landOn);
    expect(crashes, `${route} threw no errors`).toEqual([]);
  } finally {
    page.off("pageerror", onError);
  }
}
