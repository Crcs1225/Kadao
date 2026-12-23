/**
 * Add researched restaurants (free listings) with their map pins and photos. Staff only, from the command line:
 *   node scripts/import-restaurants.mjs <folder> [--photos] [--prod]
 * The folder holds restaurants.json ({ tenantSlug, listings, photos: { name: file } }) and photos/*.webp.
 * Without --photos only the listings and pins are saved. Safe to run twice: nothing is added or replaced again.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const [folder, ...flags] = process.argv.slice(2);
if (!folder || flags.some((f) => !["--photos", "--prod"].includes(f))) throw new Error("Usage: import-restaurants.mjs <folder> [--photos] [--prod]");
const cli = join(dirname(createRequire(import.meta.url).resolve("convex/package.json")), "bin", "main.js");
const target = flags.includes("--prod") ? ["--prod"] : [];

function run(name, args) {
  const r = spawnSync(process.execPath, [cli, "run", `freeListingImport:${name}`, JSON.stringify(args), ...target], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${name} failed: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const { tenantSlug, listings, photos } = JSON.parse(readFileSync(join(folder, "restaurants.json"), "utf8"));
console.log(run("importFreeListings", { tenantSlug, listings }));

if (flags.includes("--photos")) {
  for (const [name, file] of Object.entries(photos)) {
    const body = readFileSync(join(folder, "photos", file));
    const { uploadUrl } = run("restaurantPhoto", { tenantSlug, name });
    if (!uploadUrl) {
      console.log(`${name}: skipped, it has an owner or a photo`);
      continue;
    }
    const res = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "image/webp" }, body });
    if (!res.ok) throw new Error(`${name}: upload failed (${res.status})`);
    const { storageId } = await res.json();
    run("restaurantPhoto", { tenantSlug, name, photoId: storageId });
    console.log(`${name}: photo saved`);
  }
}
