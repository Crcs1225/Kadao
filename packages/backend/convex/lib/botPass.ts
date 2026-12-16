import { ConvexError, v, type Infer } from "convex/values";

import type { MutationCtx } from "../_generated/server";
import { env } from "../_generated/server";
import { phMobile } from "./dailyCounter";

/**
 * Bot check (SEC-01, decided 2026-12-16): Cloudflare Turnstile on the public forms and on every sign-in Kadao itself
 * runs. Before sending, the website or app calls `botCheck.verify` with the Turnstile answer; that leaves a pass for
 * that one purpose and that one phone, email or username, and the form or sign-in uses it up. Clerk has its own check.
 * Off until both keys are set.
 */

export const botPurpose = v.union(
  v.literal("sign_in"), v.literal("sign_up"), v.literal("recovery"),
  v.literal("request_access"), v.literal("inquiry"), v.literal("notify"),
);
export type BotPurpose = Infer<typeof botPurpose>;

/** Long enough to finish sending the form, too short to collect passes. */
export const BOT_PASS_MS = 5 * 60_000;

export const botCheckOn = () => Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);

/** Who the pass is for, as a hash: the table never holds a phone number, email or username. */
export async function passKey(purpose: BotPurpose, raw: string) {
  const who = purpose === "request_access" || purpose === "inquiry" ? phMobile(raw) : raw.trim().toLowerCase();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${purpose}:${who}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Uses up the pass for this purpose and person. Refuses without one (when the check is on). */
export async function spendBotPass(ctx: MutationCtx, purpose: BotPurpose, who: string) {
  if (!botCheckOn()) return;
  const key = await passKey(purpose, who);
  const passes = await ctx.db.query("botPasses").withIndex("by_key", (q) => q.eq("key", key)).take(20);
  for (const pass of passes) await ctx.db.delete("botPasses", pass._id);
  if (!passes.some((pass) => pass.expiresAt > Date.now())) throw new ConvexError({ code: "bot_check_required" });
}
