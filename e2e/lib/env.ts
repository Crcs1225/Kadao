/**
 * Where the staging tests run. Defaults are staging (kadao.vercel.app with the dev Convex deployment);
 * the Convex URL is public (it is in the web app's bundle). Never point these at production: the tests
 * book, pay (demo payments) and cancel with the demo accounts.
 */
export const WEB_ORIGIN = (process.env.KADAO_E2E_ORIGIN ?? "https://kadao.vercel.app").replace(/\/$/, "");
export const CONVEX_URL = process.env.KADAO_E2E_CONVEX_URL ?? "https://energized-manatee-889.convex.cloud";
export const TENANT = "bolinao";

/** The shared demo password (public in the repo) for tourist, driver, dispatcher, resort, restaurant and guide demos. */
export const DEMO_PASSWORD = "Bolinao-Demo-2026";
/** Admin, super admin, LGU and accountant demo logins use DEMO_STAFF_PASSWORD on the deployment. */
export const STAFF_PASSWORD = process.env.KADAO_E2E_STAFF_PASSWORD ?? "";
export const STAFF_USERNAMES = new Set(["admin", "superadmin", "lgu", "accountant"]);

export function passwordFor(username: string) {
  if (!STAFF_USERNAMES.has(username)) return DEMO_PASSWORD;
  if (!STAFF_PASSWORD) throw new Error(`Set KADAO_E2E_STAFF_PASSWORD to sign in as ${username}.`);
  return STAFF_PASSWORD;
}

if (/kadao\.app$/.test(new URL(WEB_ORIGIN).hostname) || /warmhearted-peacock-20/.test(CONVEX_URL)) {
  throw new Error("The staging tests must never run against production.");
}

const MANILA = 8 * 3_600_000;
/** Manila calendar date (YYYY-MM-DD), `days` from today. */
export const manilaDate = (days = 0, now = Date.now()) => new Date(now + MANILA + days * 86_400_000).toISOString().slice(0, 10);
/** Manila date and HH:MM `hours` from now. */
export function manilaVisit(hours: number, now = Date.now()) {
  const at = new Date(now + hours * 3_600_000 + MANILA);
  return { date: at.toISOString().slice(0, 10), time: `${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")}` };
}
