import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

import { checkAssets } from "./check-assets.mjs";

const origin = new URL(process.env.KADAO_SMOKE_ORIGIN ?? "https://kadao.app");
const expectedRelease = process.env.KADAO_EXPECTED_RELEASE;

function request(path) {
  return fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(15_000) });
}

async function health() {
  const response = await request("/healthz");
  const payload = await response.json();
  return { response, payload, release: response.headers.get("x-kadao-release") };
}

async function waitForRelease() {
  if (!expectedRelease) return await health();
  assert.match(expectedRelease, /^[a-f0-9]{40}$/);
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    const result = await health().catch(() => null);
    if (result?.release === expectedRelease) return result;
    await delay(10_000);
  }
  throw new Error(`Netlify did not publish ${expectedRelease} within five minutes.`);
}

async function verifyProduction() {
  const { response, payload } = await waitForRelease();
  const readinessFields = ["tenantReady", "settingsReady", "faresReady"];
  assert(payload && readinessFields.every((field) => typeof payload[field] === "boolean"), "Backend readiness response is incomplete");
  const missing = readinessFields.filter((field) => !payload[field]);
  if (missing.length) {
    assert.equal(response.status, 503);
    assert.equal(payload.status, "setup_required");
    const message = `Pilot setup pending: ${missing.join(", ")}`;
    if (process.env.KADAO_REQUIRE_PILOT_READY === "true") throw new Error(message);
    console.log(`::warning::${message}`);
  } else {
    assert.equal(response.status, 200);
    assert.equal(payload.status, "ready");
  }

  const publicPages = ["/", "/discover", "/resorts", "/restaurants", "/guides", "/sign-in", "/privacy", "/terms", "/robots.txt", "/sitemap.xml", "/ads.txt"];
  const protectedPages = ["/dashboard", "/admin", "/accountant", "/dispatcher", "/driver", "/guide", "/lgu", "/resort", "/restaurant"];
  await Promise.all([
    ...publicPages.map(async (path) => {
      const page = await request(path);
      assert.equal(page.status, 200, `Public route ${path}`);
      if (path === "/robots.txt") assert((await page.text()).includes(`Sitemap: ${new URL("/sitemap.xml", origin)}`));
      else if (path === "/sitemap.xml") {
        const pages = await page.text();
        for (const listed of ["/", "/weekend-guide"]) assert(pages.includes(`<loc>${new URL(listed, origin)}</loc>`), `Sitemap lists ${listed}`);
      }
      else if (path === "/resorts" || path === "/restaurants") {
        // Search engines need the listings in the page itself, not only after its scripts ran.
        assert(new RegExp(`href="${path}/[a-z0-9]{10,}"`).test(await page.text()), `${path} is sent with its listings`);
      }
      else await page.body?.cancel();
    }),
    ...protectedPages.map(async (path) => {
      const page = await request(path);
      await page.body?.cancel();
      assert([302, 303, 307, 308].includes(page.status), `Protected route ${path} returned ${page.status}`);
      const location = page.headers.get("location");
      assert(location, `Missing redirect from ${path}`);
      const target = new URL(location, origin);
      assert.equal(target.origin, origin.origin);
      assert.equal(target.pathname, "/sign-in");
    }),
  ]);

  await checkAssets(origin);

  console.log(`Production smoke passed for ${publicPages.length} public and ${protectedPages.length} protected routes.`);
}

try {
  await verifyProduction();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
