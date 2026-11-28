import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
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

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_profileId", (q) => q.eq("profileId", me._id))
      .filter((q) => q.eq(q.field("read"), false))
      .take(200);
    for (const n of unread) await ctx.db.patch("notifications", n._id, { read: true });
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
