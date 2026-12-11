import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { optionalProfile, requireProfile } from "./lib/auth";

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return [];
    return await ctx.db
      .query("notifications")
      .withIndex("by_profileId", (q) => q.eq("profileId", me._id))
      .order("desc")
      .take(50);
  },
});

export const page = query({
  args: { paginationOpts: paginationOptsValidator, unreadOnly: v.boolean(), type: v.optional(v.union(v.literal("booking"), v.literal("promotion"), v.literal("system"))) },
  handler: async (ctx, { paginationOpts, unreadOnly, type }) => {
    const me = await requireProfile(ctx);
    const rows = unreadOnly
      ? ctx.db.query("notifications").withIndex("by_profileId_and_read", (q) => q.eq("profileId", me._id).eq("read", false))
      : ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id));
    const filtered = type ? rows.filter((q) => q.eq(q.field("type"), type)) : rows;
    return filtered.order("desc").paginate({ ...paginationOpts, maximumRowsRead: 100, numItems: Math.min(50, paginationOpts.numItems) });
  },
});

/** The newest notice: an open console page rings when it changes. */
export const latest = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    const n = me && await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").first();
    return n ? { id: n._id, at: n._creationTime, title: n.title, body: n.body, read: n.read } : null;
  },
});

const UNREAD_LIMIT = 100;

export const unreadCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const unread = await ctx.db.query("notifications").withIndex("by_profileId_and_read", (q) => q.eq("profileId", me._id).eq("read", false)).take(UNREAD_LIMIT);
    return unread.length;
  },
});

const READ_BATCH = 200;

async function clearUnread(ctx: MutationCtx, profileId: Id<"profiles">, through: number) {
  const unread = await ctx.db.query("notifications").withIndex("by_profileId_and_read", (q) =>
    q.eq("profileId", profileId).eq("read", false).lte("_creationTime", through)).take(READ_BATCH + 1);
  for (const row of unread.slice(0, READ_BATCH)) await ctx.db.patch("notifications", row._id, { read: true });
  if (unread.length > READ_BATCH) await ctx.scheduler.runAfter(0, internal.notifications.markReadBatch, { profileId, through });
}

export const markReadBatch = internalMutation({
  args: { profileId: v.id("profiles"), through: v.number() },
  returns: v.null(),
  handler: async (ctx, { profileId, through }) => {
    await clearUnread(ctx, profileId, through);
    return null;
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const latest = await ctx.db.query("notifications").withIndex("by_profileId_and_read", (q) =>
      q.eq("profileId", me._id).eq("read", false)).order("desc").first();
    if (latest) await clearUnread(ctx, me._id, latest._creationTime);
    return null;
  },
});

export const markRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const n = await ctx.db.get("notifications", args.notificationId);
    if (!n || n.profileId !== me._id) throw new ConvexError({ code: "not_found" });
    await ctx.db.patch("notifications", n._id, { read: true });
    return null;
  },
});
