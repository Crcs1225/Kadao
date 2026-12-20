import { Resend } from "@convex-dev/resend";

import { makeFunctionReference } from "convex/server";

import { components } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { env, type MutationCtx, type QueryCtx } from "../_generated/server";
import { emailSettingsProblems } from "./emailSettings";
import { addNotification } from "./notifications";
import { localDate } from "./time";

/**
 * Email budget (decided 2026-12-14). Every email Kadao hands to Resend goes through `sendCountedEmail`: it is
 * counted per day and month, checked against the limits, logged for Platform Health, and super admins are
 * warned at 80 % and 100 %. Invites and sign-in codes always go; notices, inquiries and reports wait when a
 * limit is reached (notices stay in Updates, inquiries on the admin page).
 */

/** Email works only with a key and good settings on a cloud deployment (links and sender). */
export const emailEnabled = () => Boolean(env.RESEND_API_KEY) && emailSettingsProblems(env).length === 0;
/** Addresses that never belong to anyone (RFC 2606): tests use them, and bounces hurt the sender's name. */
export const RESERVED = /[@.](example\.(com|net|org)|example|test|invalid|localhost)$/;
/** Where an account gets email: an added address, else a sign-in email. */
export const addressOf = (p: Doc<"profiles">) => p.alertEmail ?? (p.username.includes("@") ? p.username : null);

export type EmailKind = Doc<"emailLog">["kind"];
export const PRIORITY_KINDS: readonly EmailKind[] = ["invite", "code"];
export const DEFAULT_BUDGET = { dailyLimit: 100, monthlyLimit: 3000, inquiryDaily: 40, perBusinessDaily: 5 } as const;
const WARN_AT = [80, 100] as const;

export const resend = new Resend(components.resend, {
  apiKey: env.RESEND_API_KEY ?? "",
  // Delivery events only arrive through the webhook, so the callback is set only when it is configured.
  // A plain reference: importing `internal` here would make the generated api types refer to themselves.
  ...(env.RESEND_WEBHOOK_SECRET
    ? { webhookSecret: env.RESEND_WEBHOOK_SECRET, onEmailEvent: makeFunctionReference<"mutation">("emailHealth:onEmailEvent") }
    : {}),
  initialBackoffMs: 30_000,
  retryAttempts: 5,
  testMode: false,
});

export async function emailBudget(ctx: QueryCtx) {
  const row = await ctx.db.query("emailBudget").first();
  return row ? { dailyLimit: row.dailyLimit, monthlyLimit: row.monthlyLimit, inquiryDaily: row.inquiryDaily, perBusinessDaily: row.perBusinessDaily } : { ...DEFAULT_BUDGET };
}

export const usageKeys = (now = Date.now()) => {
  const day = localDate(now);
  return { day: `d:${day}`, month: `m:${day.slice(0, 7)}` };
};

export async function usageOf(ctx: QueryCtx, key: string) {
  return await ctx.db.query("emailUsage").withIndex("by_key", (q) => q.eq("key", key)).unique();
}

const count = (row: Doc<"emailUsage"> | null, kind?: EmailKind) => (row ? (kind ? row[kind] : row.total) : 0);

/** Whether an email of this kind may go now (limits and the inquiry share of the day). */
export async function emailAllowed(ctx: QueryCtx, kind: EmailKind) {
  if (PRIORITY_KINDS.includes(kind)) return true;
  const budget = await emailBudget(ctx);
  const keys = usageKeys();
  const [day, month] = await Promise.all([usageOf(ctx, keys.day), usageOf(ctx, keys.month)]);
  if (count(day) >= budget.dailyLimit || count(month) >= budget.monthlyLimit) return false;
  return kind !== "inquiry" || count(day, "inquiry") < budget.inquiryDaily;
}

async function bump(ctx: MutationCtx, key: string, kind: EmailKind, limit: number, label: string) {
  const row = await usageOf(ctx, key);
  const next = row
    ? { total: row.total + 1, [kind]: row[kind] + 1 }
    : { key, total: 1, invite: 0, code: 0, notice: 0, inquiry: 0, report: 0, warned: [] as number[], [kind]: 1 };
  const total = next.total;
  const warned = row?.warned ?? [];
  const reached = WARN_AT.filter((pct) => total >= Math.ceil((limit * pct) / 100) && !warned.includes(pct));
  if (row) await ctx.db.patch("emailUsage", row._id, { ...next, ...(reached.length ? { warned: [...warned, ...reached] } : {}) });
  else await ctx.db.insert("emailUsage", { ...(next as Omit<Doc<"emailUsage">, "_id" | "_creationTime">), warned: reached });
  const top = reached.at(-1);
  if (top === undefined) return;
  const title = top >= 100 ? `Email limit reached (${label})` : `Email limit ${top}% used (${label})`;
  const body = `Kadao has sent ${total} of ${limit} emails ${label === "today" ? "today" : "this month"}. ${top >= 100
    ? "Notice and inquiry emails now wait; invites and sign-in codes still go."
    : "Check Platform Health, or raise the limit there if you upgraded Resend."}`;
  // In the app, and by email even past the limit: this is the email that says the limit was reached.
  for (const tenant of await ctx.db.query("tenants").take(20)) {
    const admins = await ctx.db.query("profiles").withIndex("by_tenantId_and_activeRole", (q) => q.eq("tenantId", tenant._id).eq("activeRole", "super_admin")).take(20);
    for (const p of admins) {
      if (p.suspended || p.deletedAt) continue;
      await addNotification(ctx, { tenantId: tenant._id, profileId: p._id, title, body, email: false });
      const to = addressOf(p);
      if (to && !RESERVED.test(to)) {
        const mail = emailBody(title, [body]);
        await sendCountedEmail(ctx, { kind: "notice", to, subject: title, ...mail, priority: true });
      }
    }
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Kadao's plain email layout: a title, paragraphs and an optional button link. */
export function emailBody(subject: string, paragraphs: readonly string[], link?: { label: string; url: string }, preferences?: { label: string; url: string }) {
  const textLinks = [link, preferences].flatMap((item) => item ? [`${item.label}: ${item.url}`] : []);
  const text = [...paragraphs, ...textLinks, "Kadao"].join("\n\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2937;max-width:520px">
<h1 style="font-size:20px">${escapeHtml(subject)}</h1>${paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}
${link ? `<p><a href="${escapeHtml(link.url)}" style="display:inline-block;background:#3a86ff;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:bold">${escapeHtml(link.label)}</a></p>` : ""}${preferences ? `<p><a href="${escapeHtml(preferences.url)}">${escapeHtml(preferences.label)}</a></p>` : ""}<p style="color:#6b7280;font-size:13px">Kadao</p></div>`;
  return { text, html };
}

/**
 * Send one email inside the budget. Returns false (nothing sent) when the limit is reached for this kind.
 * Callers keep their own fallback (the notice in Updates, the inquiry on the admin page).
 */
export async function sendCountedEmail(ctx: MutationCtx, args: { kind: EmailKind; to: string; subject: string; text: string; html: string; priority?: boolean; inviteId?: Id<"accountInvites"> }) {
  if (!emailEnabled() || (!args.priority && !(await emailAllowed(ctx, args.kind)))) return false;
  const subject = args.subject.replace(/\s+/g, " ").slice(0, 150);
  const emailId = await resend.sendEmail(ctx, {
    from: env.AUTH_EMAIL_FROM ?? "Kadao <onboarding@resend.dev>", to: args.to, subject, html: args.html, text: args.text,
  });
  const budget = await emailBudget(ctx);
  const keys = usageKeys();
  await bump(ctx, keys.day, args.kind, budget.dailyLimit, "today");
  await bump(ctx, keys.month, args.kind, budget.monthlyLimit, "this month");
  await ctx.db.insert("emailLog", { at: Date.now(), kind: args.kind, to: args.to, subject, emailId, status: "queued", bounced: false, ...(args.inviteId ? { inviteId: args.inviteId } : {}) });
  return true;
}
