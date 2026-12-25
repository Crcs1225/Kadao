import { RETENTION_DAYS } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { env, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { requireProfile, signedInProfile } from "./lib/auth";
import { addressOf, emailBody, emailEnabled, RESERVED, sendCountedEmail } from "./lib/emailBudget";
import { renderKadaoAuthEmail } from "./lib/emailTemplate";

/**
 * Notices by email (2026-12-11), so an owner or admin hears about an order, a payment or an SOS with the website
 * closed. Which notices go out is decided in lib/notifications.ts. Accounts that sign in with an email use that
 * address; accounts Kadao made with a username add one here and confirm it with a code.
 */

const MIN = 60_000;
const CODE_MS = 15 * MIN;
const MAX_TRIES = 5;
const MAX_CODES_PER_DAY = 5;
const DAY = 24 * 60 * MIN;
const ADDRESS = /^[^\s@<>",;:\\]+@[^\s@<>",;:\\]+\.[^\s@<>",;:\\]{2,}$/;
/** Addresses that never belong to anyone (RFC 2606): tests use them, and bounces hurt the sender's name. */

export { emailEnabled };

/** Both kinds were checked: a sign-in email by the sign-up, an added one by its code. */


const UPDATES: Partial<Record<Doc<"profiles">["activeRole"], string>> = {
  tourist: "/dashboard/updates", driver: "/driver/updates", guide: "/guide/updates", resort: "/resort/updates",
  restaurant: "/restaurant/updates", accountant: "/accountant/updates", admin: "/admin/updates", super_admin: "/admin/updates",
};

async function deliver(ctx: MutationCtx, kind: "notice" | "code", to: string, subject: string, body: string, link?: { label: string; url: string }) {
  const { text, html } = emailBody(subject, [body], link);
  return await sendCountedEmail(ctx, { kind, to, subject, text, html });
}

/** Apply the Kadao layout to the auth SDK's existing copy, without changing its delivery settings or challenge. */
export const sendAuthEmail = internalMutation({
  args: {
    options: v.object({
      apiKey: v.string(), testMode: v.boolean(), initialBackoffMs: v.number(), retryAttempts: v.number(),
      onEmailEvent: v.optional(v.object({ fnHandle: v.string() })),
    }),
    from: v.string(), to: v.array(v.string()), subject: v.optional(v.string()),
    text: v.optional(v.string()), html: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    const html = args.html ?? (args.subject && args.text ? renderKadaoAuthEmail(env.SITE_URL, args.subject, args.text) : undefined);
    return await ctx.runMutation(components.resend.lib.sendEmail, { ...args, html });
  },
});

/** Scheduled by addNotification, so a mail problem never undoes the booking it is about. */
export const send = internalMutation({
  args: { notificationId: v.id("notifications") },
  returns: v.null(),
  handler: async (ctx, { notificationId }) => {
    const n = await ctx.db.get("notifications", notificationId);
    const p = n ? await ctx.db.get("profiles", n.profileId) : null;
    const to = p && !p.deletedAt ? addressOf(p) : null;
    if (!n || !p || !to || RESERVED.test(to) || !emailEnabled()) return null;
    const site = (env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
    await deliver(ctx, "notice", to, n.title, n.body, { label: "Open Kadao", url: `${site}${UPDATES[p.activeRole] ?? "/console"}` });
    return null;
  },
});

/** Privacy: sent emails (names, numbers, booking details) are not kept after a week. */
export const purgeSent = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.runMutation(components.resend.lib.cleanupOldEmails, { olderThan: RETENTION_DAYS.sentEmails * DAY });
    await ctx.runMutation(components.resend.lib.cleanupAbandonedEmails, { olderThan: RETENTION_DAYS.sentEmails * DAY });
    const old = await ctx.db.query("emailLog").withIndex("by_at", (q) => q.lt("at", Date.now() - RETENTION_DAYS.sentEmails * DAY)).take(500);
    for (const row of old) await ctx.db.delete("emailLog", row._id);
    return null;
  },
});

/** Where the signed-in person's notices are emailed. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await signedInProfile(ctx);
    if (!me) return null;
    return { available: emailEnabled(), address: addressOf(me), added: me.alertEmail !== undefined, waitingFor: me.alertEmailCheck?.email ?? null };
  },
});

/** Email a 6-digit code to the address the person wants their notices at. */
export const add = mutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    if (!emailEnabled()) throw new ConvexError({ code: "alert_email_unavailable" });
    const email = args.email.trim().toLowerCase();
    if (email.length > 254 || !ADDRESS.test(email)) throw new ConvexError({ code: "invalid_alert_email" });
    const now = Date.now();
    const last = me.alertEmailCheck ?? me.alertEmailSent;
    const sent = last && now - last.since < DAY ? last : { since: now, codes: 0 };
    // Typing other people's addresses must not turn Kadao into a way to mail them.
    if (sent.codes >= MAX_CODES_PER_DAY) throw new ConvexError({ code: "alert_email_wait" });
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
    await ctx.db.patch("profiles", me._id, { alertEmailCheck: { email, code, expiresAt: now + CODE_MS, tries: 0, since: sent.since, codes: sent.codes + 1 } });
    await deliver(ctx, "code", email, "Your Kadao code", `${code} is your code to get Kadao notices at this address. It works for 15 minutes. If you did not ask for it, ignore this email.`);
    return null;
  },
});

/** Returns false for a wrong code (a throw would undo counting the try). */
export const confirm = mutation({
  args: { code: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { code }) => {
    const me = await requireProfile(ctx);
    const check = me.alertEmailCheck;
    if (!check || Date.now() > check.expiresAt || check.tries >= MAX_TRIES) throw new ConvexError({ code: "alert_code_expired" });
    if (code.trim() !== check.code) {
      await ctx.db.patch("profiles", me._id, { alertEmailCheck: { ...check, tries: check.tries + 1 } });
      return false;
    }
    await ctx.db.patch("profiles", me._id, { alertEmail: check.email, alertEmailCheck: undefined, alertEmailSent: { since: check.since, codes: check.codes } });
    return true;
  },
});

/** Stop using the added address (or forget one waiting for its code). */
export const remove = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const check = me.alertEmailCheck;
    await ctx.db.patch("profiles", me._id, check
      ? { alertEmailCheck: undefined, alertEmailSent: { since: check.since, codes: check.codes } }
      : { alertEmail: undefined });
    return null;
  },
});
