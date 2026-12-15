/**
 * A page that opens is not enough: on 2026-12-15 a release went live without its styles, scripts and pictures, and
 * every page still answered 200. This loads what the home page links to, two files from public/, and one of them
 * through the image resizer: a later release had the files, but every resized picture was a 404.
 *
 *   node apps/web/scripts/check-assets.mjs https://kadao.app
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkAssets(origin) {
  const get = (path) => fetch(new URL(path, origin), { signal: AbortSignal.timeout(20_000) });
  const html = await (await get("/")).text();
  const built = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css)[^"]*)"/g)].map((m) => m[1].replaceAll("&amp;", "&")))];
  assert(built.some((path) => path.includes(".css")) && built.some((path) => path.includes(".js")), "The home page links no styles or scripts");
  const files = [...built, "/kadao-icon.png", "/tour-stops/patar.webp", "/_next/image?url=%2Fkadao-icon.png&w=96&q=75"];
  await Promise.all(files.map(async (path) => {
    const file = await get(path);
    await file.body?.cancel();
    const type = file.headers.get("content-type") ?? "";
    assert(file.status === 200 && !type.startsWith("text/html"), `${path} returned ${file.status} ${type}`);
  }));
  console.log(`${files.length} styles, scripts and pictures load from ${new URL(origin).host}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await checkAssets(process.argv[2]);
