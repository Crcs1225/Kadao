import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { action, env, internalMutation, query } from "./_generated/server";
import { BOT_PASS_MS, botCheckOn, botPurpose, passKey } from "./lib/botPass";

/** Cloudflare Turnstile for the website and the app (see lib/botPass.ts). */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Answers that say nothing about the visitor: Cloudflare has a problem, or Kadao's key is wrong. */
const NOT_THE_VISITOR = new Set(["internal-error", "missing-input-secret", "invalid-input-secret"]);

/** The public key the check is drawn with, or null when the check is off. */
export const config = query({
  args: {},
  returns: v.object({ siteKey: v.union(v.string(), v.null()) }),
  handler: async () => ({ siteKey: botCheckOn() ? env.TURNSTILE_SITE_KEY! : null }),
});

export const grant = internalMutation({
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }) => {
    await ctx.db.insert("botPasses", { key, expiresAt: Date.now() + BOT_PASS_MS });
    return null;
  },
});

/** Checks one Turnstile answer with Cloudflare and leaves a pass for the form or sign-in that follows. */
export const verify = action({
  args: { purpose: botPurpose, who: v.string(), token: v.string() },
  returns: v.null(),
  handler: async (ctx, { purpose, who, token }): Promise<null> => {
    if (!botCheckOn()) return null;
    if (!token || token.length > 2048 || who.length > 254) throw new ConvexError({ code: "bot_check_failed" });
    if (!(await askCloudflare(token, purpose))) throw new ConvexError({ code: "bot_check_failed" });
    await ctx.runMutation(internal.botCheck.grant, { key: await passKey(purpose, who) });
    return null;
  },
});

/**
 * When Cloudflare cannot answer, or the secret key is wrong, people get through: drivers and staff must be able to
 * sign in, and the rate limits on sign-ins and forms still hold. It is logged.
 */
async function askCloudflare(token: string, purpose: string): Promise<boolean> {
  let answer: { success?: boolean; action?: string; "error-codes"?: string[] };
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
    });
    answer = await response.json() as typeof answer;
  } catch {
    console.error("Turnstile did not answer: the bot check was skipped.");
    return true;
  }
  const errors = answer["error-codes"] ?? [];
  if (!answer.success && errors.some((code) => NOT_THE_VISITOR.has(code))) {
    console.error(`Turnstile could not check (${errors.join(", ")}): the bot check was skipped.`);
    return true;
  }
  // An answer made on one form cannot be used on another (Cloudflare's test keys send no action).
  return answer.success === true && (!answer.action || answer.action === purpose);
}

/** Hourly: passes nobody used. */
export const purgeOld = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db.query("botPasses").withIndex("by_expiresAt", (q) => q.lt("expiresAt", Date.now())).take(500);
    for (const pass of old) await ctx.db.delete("botPasses", pass._id);
    if (old.length === 500) await ctx.scheduler.runAfter(0, internal.botCheck.purgeOld, {});
    return null;
  },
});
