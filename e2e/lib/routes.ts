import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Every page of the web app, read from apps/web/src/app at test time, so a new page is tested
 * without editing this suite. Pages with a [dynamic] segment are left out (the specs open some of
 * them with real ids).
 */
const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "web", "src", "app");

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name === "page.tsx" ? [relative(APP_DIR, dir)] : [];
  });
}

export const STATIC_ROUTES: string[] = pages(APP_DIR)
  .map((dir) => `/${dir.split(sep).filter((part) => !/^\(.*\)$/.test(part)).join("/")}`)
  .filter((route) => !route.includes("["))
  .sort();

/**
 * Pages that only forward to another page (`redirect("/somewhere")` in their page.tsx), with the path
 * they land on: opening them must end there, not on the page itself.
 */
export const REDIRECTS: Map<string, string> = new Map(
  pages(APP_DIR).flatMap((dir) => {
    const source = readFileSync(join(APP_DIR, dir, "page.tsx"), "utf8");
    const target = /\bredirect\(\s*["'`](\/[^"'`#?]*)/.exec(source)?.[1];
    const route = `/${dir.split(sep).filter((part) => !/^\(.*\)$/.test(part)).join("/")}`;
    return target && !route.includes("[") ? [[route, target] as const] : [];
  }),
);

/** Pages that need a link from an email or invite; they only show "link expired" without one. */
const NEEDS_TOKEN = new Set(["/accept-invite", "/reset-password", "/validate-email"]);

/** The demo account that opens each signed-in area. The super admin opens every admin page. */
const AREAS: { prefix: string; username: string }[] = [
  { prefix: "/admin", username: "superadmin" },
  { prefix: "/account", username: "superadmin" },
  { prefix: "/console", username: "superadmin" },
  { prefix: "/dispatcher", username: "dispatcher" },
  { prefix: "/lgu", username: "lgu" },
  { prefix: "/accountant", username: "accountant" },
  { prefix: "/resort", username: "resort" },
  { prefix: "/restaurant", username: "restaurant" },
  { prefix: "/dashboard", username: "tourist" },
  { prefix: "/report-bug", username: "tourist" },
  { prefix: "/driver", username: "driver01" },
  { prefix: "/guide", username: "guide01" },
];

const inArea = (route: string, prefix: string) => route === prefix || route.startsWith(`${prefix}/`);

export const accountFor = (route: string) => AREAS.find(({ prefix }) => inArea(route, prefix))?.username;

export const PUBLIC_ROUTES = STATIC_ROUTES.filter((route) => !accountFor(route) && !NEEDS_TOKEN.has(route));

/** Signed-in pages grouped by the account that opens them. */
export const ROUTES_BY_ACCOUNT: Map<string, string[]> = STATIC_ROUTES.reduce((map, route) => {
  const username = accountFor(route);
  if (username) map.set(username, [...(map.get(username) ?? []), route]);
  return map;
}, new Map<string, string[]>());

/** The admin also opens the dispatcher and LGU views (canOpenConsole in apps/web/src/lib/consoles.ts). */
export const ADMIN_ALSO_OPENS = ["/dispatcher", "/lgu"];
