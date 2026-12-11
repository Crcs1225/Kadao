import { ConvexError, v } from "convex/values";

import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { env, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { requireProfile, signedInProfile } from "./lib/auth";
import { emailSettingsProblems } from "./lib/emailSettings";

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
const RESERVED = /[@.](example\.(com|net|org)|example|test|invalid|localhost)$/;

export const emailEnabled = () => Boolean(env.RESEND_API_KEY) && emailSettingsProblems(env).length === 0;

/** Both kinds were checked: a sign-in email by the sign-up, an added one by its code. */
const addressOf = (p: Doc<"profiles">) => p.alertEmail ?? (p.username.includes("@") ? p.username : null);

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const UPDATES: Partial<Record<Doc<"profiles">["activeRole"], string>> = {
  tourist: "/dashboard/updates", driver: "/driver/updates", guide: "/guide/updates", resort: "/resort/updates",
  restaurant: "/restaurant/updates", accountant: "/accountant/updates", admin: "/admin/updates", super_admin: "/admin/updates",
};

async function deliver(ctx: MutationCtx, to: string, subject: string, body: string, link?: { label: string; url: string }) {
  const text = `${body}${link ? `\n\n${link.label}: ${link.url}` : ""}\n\nKadao`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2937;max-width:520px">
<h1 style="font-size:20px">${escapeHtml(subject)}</h1><p>${escapeHtml(body)}</p>
${link ? `<p><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>` : ""}<p style="color:#6b7280;font-size:13px">Kadao</p></div>`;
  await ctx.runMutation(components.resend.lib.sendEmail, {
    options: { apiKey: env.RESEND_API_KEY ?? "", initialBackoffMs: 30_000, retryAttempts: 5, testMode: false },
    from: env.AUTH_EMAIL_FROM ?? "Kadao <onboarding@resend.dev>",
    to: [to], subject: subject.replace(/\s+/g, " ").slice(0, 150), html, text,
  });
}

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
    await deliver(ctx, to, n.title, n.body, { label: "Open Kadao", url: `${site}${UPDATES[p.activeRole] ?? "/console"}` });
    return null;
  },
});

/** Privacy: sent emails (names, numbers, booking details) are not kept after a week. */
export const purgeSent = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.runMutation(components.resend.lib.cleanupOldEmails, { olderThan: 7 * DAY });
    await ctx.runMutation(components.resend.lib.cleanupAbandonedEmails, { olderThan: 7 * DAY });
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
    await deliver(ctx, email, "Your Kadao code", `${code} is your code to get Kadao notices at this address. It works for 15 minutes. If you did not ask for it, ignore this email.`);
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
