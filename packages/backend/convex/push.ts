import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { env, internalAction, internalMutation, internalQuery, mutation } from "./_generated/server";
import { optionalProfile, requireProfile } from "./lib/auth";

/**
 * Phone alerts (decided 2026-12-08): the Kadao app registers its Expo push token for the signed-in
 * person, and every notice for them (lib/notifications.ts) is also sent to their phones.
 */

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
/** A person signed in on more phones than this keeps alerts on the latest ones only. */
const MAX_PHONES = 5;
const TOKEN = /^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

export const register = mutation({
  args: { token: v.string(), platform: v.union(v.literal("ios"), v.literal("android")) },
  returns: v.null(),
  handler: async (ctx, { token, platform }) => {
    const me = await requireProfile(ctx);
    if (!TOKEN.test(token)) throw new ConvexError({ code: "invalid_push_token" });
    const now = Date.now();
    // A phone passed to someone else signs in as them: the token moves to the new person.
    const existing = await ctx.db.query("pushTokens").withIndex("by_token", (q) => q.eq("token", token)).first();
    if (existing) {
      await ctx.db.patch("pushTokens", existing._id, { profileId: me._id, platform, updatedAt: now });
    } else {
      await ctx.db.insert("pushTokens", { profileId: me._id, token, platform, updatedAt: now });
    }
    const mine = await ctx.db.query("pushTokens").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(50);
    for (const old of mine.sort((a, b) => b.updatedAt - a.updatedAt).slice(MAX_PHONES)) await ctx.db.delete("pushTokens", old._id);
    return null;
  },
});

/**
 * Signing out: this phone stops getting the person's alerts. Without signal this arrives after the phone has signed
 * out, so it works signed out too: only the phone knows its own token. Someone else signed in cannot remove it.
 */
export const unregister = mutation({
  args: { token: v.string() },
  returns: v.null(),
  handler: async (ctx, { token }) => {
    const me = await optionalProfile(ctx);
    const row = await ctx.db.query("pushTokens").withIndex("by_token", (q) => q.eq("token", token)).first();
    if (row && (!me || row.profileId === me._id)) await ctx.db.delete("pushTokens", row._id);
    return null;
  },
});

export const toSend = internalQuery({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const n = await ctx.db.get("notifications", notificationId);
    if (!n) return null;
    const tokens = await ctx.db.query("pushTokens").withIndex("by_profileId", (q) => q.eq("profileId", n.profileId)).take(MAX_PHONES);
    return { title: n.title, body: n.body, bookingId: n.bookingId, chat: n.chat ?? null, staffQueue: n.staffQueue ?? null, rideRequest: n.rideRequest ?? null, tokens: tokens.map((t) => t.token) };
  },
});

export const forget = internalMutation({
  args: { tokens: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { tokens }) => {
    for (const token of tokens) {
      const row = await ctx.db.query("pushTokens").withIndex("by_token", (q) => q.eq("token", token)).first();
      if (row) await ctx.db.delete("pushTokens", row._id);
    }
    return null;
  },
});

/** Send one notice to the person's phones through Expo. Phones that uninstalled the app are forgotten. */
export const send = internalAction({
  args: { notificationId: v.id("notifications") },
  returns: v.null(),
  handler: async (ctx, { notificationId }) => {
    const notice = await ctx.runQuery(internal.push.toSend, { notificationId });
    if (!notice || notice.tokens.length === 0) return null;
    const messages = notice.tokens.map((to) => ({
      to, title: notice.title, body: notice.body, sound: "default", priority: "high", channelId: "default",
      data: { ...(notice.rideRequest ? { rideRequest: notice.rideRequest } : {}), ...(notice.staffQueue ? { staffQueue: notice.staffQueue } : {}), ...(notice.bookingId ? { bookingId: notice.bookingId } : {}), ...(notice.chat ? { chatKind: notice.chat.kind, chatId: notice.chat.id } : {}) },
    }));
    const response = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify(messages),
    });
    if (!response.ok) {
      console.warn(`Expo push failed: HTTP ${response.status}`);
      return null;
    }
    const result = (await response.json()) as { data?: { status: string; details?: { error?: string } }[] };
    const gone = (result.data ?? []).flatMap((r, i) => (r.status === "error" && r.details?.error === "DeviceNotRegistered" ? [notice.tokens[i]!] : []));
    if (gone.length > 0) await ctx.runMutation(internal.push.forget, { tokens: gone });
    return null;
  },
});
