#!/usr/bin/env node
/**
 * Fails when the web or phone app calls a Convex function that the deployment does not have
 * (for example the web app was deployed ahead of the backend: "Could not find public function").
 *
 * Usage (from the repo root, with CONVEX_DEPLOY_KEY for the deployment to check):
 *   node scripts/check-deployed-functions.mjs
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const APP_DIRS = ["apps/web/src", "apps/mobile/src"];
const SOURCE = /\.(ts|tsx)$/;
const TEST = /\.test\.(ts|tsx)$/;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (SOURCE.test(name) && !TEST.test(name)) yield path;
  }
}

/** Every `api.module.function` (or `api.folder.module.function`) the apps reference. */
function referenced() {
  const used = new Map();
  for (const dir of APP_DIRS) {
    for (const file of files(join(ROOT, dir))) {
      for (const m of readFileSync(file, "utf8").matchAll(/\bapi((?:\.[A-Za-z_]\w*){2,})/g)) {
        const parts = m[1].slice(1).split(".");
        const name = `${parts.slice(0, -1).join("/")}:${parts.at(-1)}`;
        if (!used.has(name)) used.set(name, relative(ROOT, file).replaceAll("\\", "/"));
      }
    }
  }
  return used;
}

function deployed() {
  const out = execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["convex", "function-spec"], {
    cwd: join(ROOT, "packages/backend"), encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], shell: process.platform === "win32",
  });
  const spec = JSON.parse(out);
  const names = new Set(spec.functions.filter((f) => f.visibility?.kind === "public").map((f) => f.identifier.replace(/\.js:/, ":")));
  return { url: spec.url, names };
}

const used = referenced();
const { url, names } = deployed();
const missing = [...used].filter(([name]) => !names.has(name));
console.log(`${used.size} functions used by the apps; ${names.size} public functions on ${url}.`);
if (missing.length) {
  for (const [name, file] of missing) console.error(`::error file=${file}::${name} is used here but is not deployed on ${url}`);
  process.exit(1);
}
console.log("Every function the apps call is deployed.");
