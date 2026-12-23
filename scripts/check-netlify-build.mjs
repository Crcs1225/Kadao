/**
 * After `netlify build`, before the upload: the site must have its real public settings. Netlify gives builds that run
 * elsewhere a masked value (asterisks and the last characters) for every variable marked secret, and a site built with
 * those answers every page with an error. The pages must also use a font class their stylesheet has: without it the
 * whole site opens in the system font.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const roots = ["apps/web/.next/static", "apps/web/.next/server", "apps/web/.netlify/functions-internal", "apps/web/.netlify/edge-functions"];
const masked = /["'`=]\*{8,}[A-Za-z0-9+/=$_-]{1,8}["'`\r\n]/;
const wanted = new Map([
  ["the live Clerk key", /pk_live_[A-Za-z0-9]{10,}/],
  ["the production Convex address", /https:\/\/warmhearted-peacock-20\.convex\.cloud/],
]);

const problems = [];
let files = 0;
for (const root of roots) {
  let names = [];
  try {
    names = readdirSync(root, { recursive: true, withFileTypes: true });
  } catch {
    if (!root.includes("functions")) problems.push(`${root} is missing`);
    continue;
  }
  for (const entry of names) {
    if (!entry.isFile() || !/\.(?:js|mjs|cjs|json|env[\w.]*)$|^\.env/.test(entry.name)) continue;
    files += 1;
    const path = join(entry.parentPath, entry.name);
    const text = readFileSync(path, "utf8");
    if (masked.test(text)) problems.push(`${path} holds a masked value`);
    for (const [name, pattern] of wanted) if (pattern.test(text)) wanted.delete(name);
  }
}
// The folder that is uploaded (ci.yml): without it every page opens with no styles, scripts or pictures.
for (const path of ["_next/static", "kadao-icon.png", "tour-stops/patar.webp"]) {
  if (!existsSync(join("apps/web/.netlify/static", path))) problems.push(`apps/web/.netlify/static/${path} is missing`);
}
// The font: the class on <html> in every ready-made page against the classes that set --font-jakarta in the styles.
const listed = (root, ending) => existsSync(root)
  ? readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith(ending)).map((e) => join(e.parentPath, e.name))
  : [];
const fontClasses = new Set(listed("apps/web/.next/static", ".css")
  .flatMap((path) => [...readFileSync(path, "utf8").matchAll(/\.([\w-]+)\s*\{[^{}]*--font-jakarta:/g)].map((m) => m[1])));
if (!fontClasses.size) problems.push("no stylesheet sets --font-jakarta");
let pages = 0;
for (const path of listed("apps/web/.next/server/app", ".html")) {
  const classes = /<html[^>]*\sclass="([^"]*)"/.exec(readFileSync(path, "utf8"))?.[1].split(/\s+/);
  if (!classes) continue;
  pages += 1;
  if (!classes.some((c) => fontClasses.has(c))) problems.push(`${path} uses a font class that is not in the styles`);
}
if (!pages) problems.push("no ready-made page to check the font in");
for (const name of wanted.keys()) problems.push(`${name} is not in the build`);
if (problems.length) {
  for (const problem of problems.slice(0, 20)) console.log(`::error::${problem}`);
  process.exit(1);
}
console.log(`Checked ${files} files: the public settings are in the build, nothing is masked, and ${pages} pages have their font.`);
