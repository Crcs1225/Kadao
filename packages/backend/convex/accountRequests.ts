import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission, requireProfile } from "./lib/auth";

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx);
    // History is kept (the admin's earlier replies stay readable); the screen shows the newest one.
    return await ctx.db.query("accountRequests").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).order("desc").first();
  },
});

export const submit = mutation({
  args: { topic: v.string(), details: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const topic = args.topic.trim();
    const details = args.details.trim();
    if (topic.length < 3 || topic.length > 80 || details.length < 10 || details.length > 1500) {
      throw new ConvexError({ code: "invalid_account_request" });
    }
    const recent = await ctx.db.query("accountRequests").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).order("desc").take(3);
    if (recent[0]?.status === "open") throw new ConvexError({ code: "account_request_open" });
    // At most three requests a day, so one account cannot flood the admin queue.
    const now = Date.now();
    if (recent.length === 3 && now - recent[2].submittedAt < 24 * 60 * 60 * 1000) throw new ConvexError({ code: "account_request_limit" });
    return await ctx.db.insert("accountRequests", {
      tenantId: profile.tenantId, profileId: profile._id, topic, details, submittedAt: now, status: "open",
    });
  },
});

export const queue = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const admin = await requirePermission(ctx, "user:suspend");
    const result = await ctx.db.query("accountRequests")
      .withIndex("by_tenantId_and_status_and_submittedAt", (q) => q.eq("tenantId", admin.tenantId).eq("status", "open"))
      .order("asc").paginate({ ...paginationOpts, numItems: Math.min(25, paginationOpts.numItems) });
    return {
      ...result,
      page: await Promise.all(result.page.map(async (request) => {
        const profile = await ctx.db.get("profiles", request.profileId);
        return { ...request, name: profile?.name ?? "Account", role: profile?.activeRole ?? null };
      })),
    };
  },
});

export const resolve = mutation({
  args: { requestId: v.id("accountRequests"), response: v.string() },
  handler: async (ctx, { requestId, response }) => {
    const admin = await requirePermission(ctx, "user:suspend");
    const request = await ctx.db.get("accountRequests", requestId);
    const text = response.trim();
    if (!request || request.tenantId !== admin.tenantId || request.status !== "open") {
      throw new ConvexError({ code: "account_request_unavailable" });
    }
    if (!text || text.length > 1000) throw new ConvexError({ code: "invalid_account_request" });
    await ctx.db.patch("accountRequests", requestId, { status: "resolved", response: text });
    await ctx.db.insert("notifications", {
      profileId: request.profileId, tenantId: admin.tenantId,
      type: "system", title: "Account request answered", body: "Open Help & Support to read Kadao’s reply.", bookingId: null, read: false,
    });
    await audit(ctx, { tenantId: admin.tenantId, actorId: admin._id, entity: "profiles", entityId: request.profileId, action: "account.request_resolved" });
    return null;
  },
});
