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
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  throw new Error(`${WEB_ORIGIN} did not serve ${expected} within 15 minutes (it serves ${seen ?? "an unknown release"}).`);
}
