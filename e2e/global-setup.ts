import { execFileSync } from "node:child_process";

import { WEB_ORIGIN } from "./lib/env";

/**
 * In CI the tests start right after the staging deploy: wait until kadao.vercel.app serves that
 * commit (its /healthz names the release), so the new pages are tested, not the previous ones.
 */
export default async function waitForRelease() {
  const expected = process.env.KADAO_E2E_EXPECTED_RELEASE;
  if (!expected) return;
  const deadline = Date.now() + 15 * 60_000;
  let seen: string | null = null;
  while (Date.now() < deadline) {
    const response = await fetch(`${WEB_ORIGIN}/healthz`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    seen = response?.headers.get("x-kadao-release") ?? null;
    if (seen === expected || (seen && webUnchanged(seen, expected))) return;
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  throw new Error(`${WEB_ORIGIN} did not serve ${expected} within 15 minutes (it serves ${seen ?? "an unknown release"}).`);
}

/**
 * Vercel skips a deploy when a commit does not affect the web app (only tests, docs, the phone app or
 * workflows). Then the release served is still current: accept it when every file changed since is
 * outside what the web app is built from. Unknown history (shallow clone, unrelated commit) waits on.
 */
const OUTSIDE_WEB = /^(?:e2e\/|docs\/|apps\/mobile\/|\.github\/|[^/]+\.md$)/;

function webUnchanged(served: string, expected: string): boolean {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", served, expected], { stdio: "ignore" });
    const changed = execFileSync("git", ["diff", "--name-only", served, expected], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
    return changed.every((file) => OUTSIDE_WEB.test(file));
  } catch {
    return false;
  }
}
