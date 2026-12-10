import { v } from "convex/values";

import { internal } from "./_generated/api";
import { env, internalAction, internalQuery } from "./_generated/server";
import { demoPaymentsEnabled } from "./lib/gateway";

/**
 * R-03 SMS fallback (2026-12-10): a ride or tour notice to someone with no Kadao app on a
 * phone (no push token) also goes by SMS through Semaphore, so web-only tourists and drivers without
 * a smartphone still hear about their ride. Off until SEMAPHORE_API_KEY is set; sends nothing then.
 */

const SEMAPHORE_URL = "https://api.semaphore.co/api/v4/messages";
/** One SMS is 160 characters; Kadao keeps a notice to two. */
const MAX_LENGTH = 300;

/** Never on a demo or local backend: its accounts have made-up numbers that may belong to strangers. */
export const smsEnabled = () => Boolean(env.SEMAPHORE_API_KEY) && !demoPaymentsEnabled();

/** Only notices about a ride or tour booking (not chat messages, promos or account notices). */
export const smsWorthy = (n: { type: string; bookingId: unknown; chat?: unknown }) => n.type === "booking" && n.bookingId !== null && !n.chat;

/** "+639171234567" or "0917 123 4567" → "09171234567"; anything else is not a PH mobile number. */
export function smsNumber(phone: string | null | undefined): string | null {
  const clean = (phone ?? "").replace(/[\s()-]/g, "");
  if (/^\+639\d{9}$/.test(clean)) return `0${clean.slice(3)}`;
  return /^09\d{9}$/.test(clean) ? clean : null;
}

export const smsText = (title: string, body: string) => {
  const text = `Kadao: ${title}${/[.!?]$/.test(title) ? "" : "."} ${body}`.replace(/\s+/g, " ").trim();
  return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH - 1)}…` : text;
};

export const toSend = internalQuery({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const n = await ctx.db.get("notifications", notificationId);
    if (!n) return null;
    const profile = await ctx.db.get("profiles", n.profileId);
    const number = smsNumber(profile?.phone);
    return number ? { number, message: smsText(n.title, n.body) } : null;
  },
});

export const send = internalAction({
  args: { notificationId: v.id("notifications") },
  returns: v.null(),
  handler: async (ctx, { notificationId }) => {
    const key = env.SEMAPHORE_API_KEY;
    if (!key || !smsEnabled()) return null;
    const sms = await ctx.runQuery(internal.sms.toSend, { notificationId });
    if (!sms) return null;
    const body = new URLSearchParams({ apikey: key, number: sms.number, message: sms.message, ...(env.SEMAPHORE_SENDER_NAME ? { sendername: env.SEMAPHORE_SENDER_NAME } : {}) });
    const response = await fetch(SEMAPHORE_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    // Never log the number or the text: only that a send failed.
    if (!response.ok) console.warn(`SMS failed: HTTP ${response.status}`);
    return null;
  },
});
