import type { Id } from "../_generated/dataModel";
import { env, type QueryCtx } from "../_generated/server";

/**
 * Links to private files (refund-claim photos, safety-report photos, business permits). Convex
 * storage links never expire, so a link that leaks (forwarded, in a screenshot, in browser history)
 * would open the file for anyone, forever. With MEDIA_URL_SECRET set, these files are served through
 * /private-media (http.ts) with a link signed for that file that expires within 6 to 12 hours; the
 * expiry is rounded so a page's links stay the same for a while (reactive queries keep them).
 * Without the secret it falls back to the plain storage link.
 */

const WINDOW_MS = 6 * 60 * 60 * 1000;

async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function privateMediaUrl(ctx: QueryCtx, id: Id<"_storage">, options?: { requireSignature?: boolean }): Promise<string | null> {
  const secret = env.MEDIA_URL_SECRET;
  const site = env.CONVEX_SITE_URL;
  if (!secret || secret.length < 32 || !site) return options?.requireSignature ? null : await ctx.storage.getUrl(id);
  const expires = (Math.floor(Date.now() / WINDOW_MS) + 2) * WINDOW_MS;
  const sig = await hmac(secret, `${id}.${expires}`);
  return `${site.replace(/\/$/, "")}/private-media?id=${encodeURIComponent(id)}&exp=${expires}&sig=${sig}`;
}

/** True when the signature matches and the link has not expired. Constant-time comparison. */
export async function verifyPrivateMedia(id: string, expires: string, sig: string, now = Date.now()): Promise<boolean> {
  const secret = env.MEDIA_URL_SECRET;
  if (!secret || secret.length < 32 || !/^\d{10,16}$/.test(expires) || Number(expires) < now || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const expected = await hmac(secret, `${id}.${expires}`);
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
