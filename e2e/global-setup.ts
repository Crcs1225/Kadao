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
    if (seen === expected) return;
    if (seen && isAncestor(seen, expected) && (webUnchanged(seen, expected) || await vercelSkipped(expected))) {
      console.log(`Vercel did not rebuild for ${expected} (web app unaffected): testing ${seen}.`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  throw new Error(`${WEB_ORIGIN} did not serve ${expected} within 15 minutes (it serves ${seen ?? "an unknown release"}).`);
}

/**
 * Vercel skips a deploy when a commit does not affect the web app (only tests, docs, the phone app,
 * its packages in the lockfile, or workflows). Then the release served is still current. Two ways to
 * tell: every file changed since is outside the web app, or Vercel's own commit status says
 * "Skipped". Unknown history (shallow clone, unrelated commit) waits on.
 */
const OUTSIDE_WEB = /^(?:e2e\/|docs\/|apps\/mobile\/|\.github\/|[^/]+\.md$)/;

function isAncestor(served: string, expected: string): boolean {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", served, expected], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function webUnchanged(served: string, expected: string): boolean {
  try {
    const changed = execFileSync("git", ["diff", "--name-only", served, expected], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
    return changed.every((file) => OUTSIDE_WEB.test(file));
  } catch {
    return false;
  }
}

/** Vercel's GitHub status on the commit reads "Skipped - Not affected" when it decided not to build. */
async function vercelSkipped(sha: string): Promise<boolean> {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo } = process.env;
  if (!token || !repo) return false;
  const response = await fetch(`https://api.github.com/repos/${repo}/commits/${sha}/statuses`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response?.ok) return false;
  const statuses = (await response.json()) as { context: string; description: string | null }[];
  return statuses.some((s) => s.context === "Vercel" && /^Skipped\b/.test(s.description ?? ""));
}
