/**
 * A page that opens is not enough: on 2026-12-15 a release went live without its styles, scripts and pictures, and
 * every page still answered 200. This loads what the home page links to, two files from public/, and one of them
 * through the image resizer: a later release had the files, but every resized picture was a 404.
 *
 *   node apps/web/scripts/check-assets.mjs https://kadao.app
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const CONNECTIONS = 6;

export async function checkAssets(origin) {
  // Right after an upload Netlify drops a connection now and then (2026-12-16): try again. A wrong answer still fails at once.
  const get = async (path, tries = 4) => {
    try {
      const file = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(20_000) });
      return { status: file.status, type: file.headers.get("content-type") ?? "", body: await file.text() };
    } catch (error) {
      if (tries <= 1) throw new Error(`${path} did not load`, { cause: error });
      await new Promise((done) => setTimeout(done, 2_000));
      return get(path, tries - 1);
    }
  };
  const html = (await get("/")).body;
  const built = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css)[^"]*)"/g)].map((m) => m[1].replaceAll("&amp;", "&")))];
  assert(built.some((path) => path.includes(".css")) && built.some((path) => path.includes(".js")), "The home page links no styles or scripts");
  const files = [...built, "/kadao-icon.png", "/tour-stops/patar.webp", "/_next/image?url=%2Fkadao-icon.png&w=96&q=75"];
  const left = [...files];
  await Promise.all(Array.from({ length: CONNECTIONS }, async () => {
    for (let path = left.shift(); path; path = left.shift()) {
      const { status, type } = await get(path);
      assert(status === 200 && !type.startsWith("text/html"), `${path} returned ${status} ${type}`);
    }
  }));
  console.log(`${files.length} styles, scripts and pictures load from ${new URL(origin).host}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await checkAssets(process.argv[2]);
