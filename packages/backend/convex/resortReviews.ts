import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { ownResort, presentStayReview } from "./lib/stays";

/**
 * The place answers guest reviews in public (shown under the review). Only published (admin-approved)
 * reviews of the owner's own place can be answered; an empty reply removes it.
 */

/** Published reviews of the owner's place, newest first, with any reply. */
export const mine = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const { resort } = await ownResort(ctx);
    const result = await ctx.db.query("stayReviews").withIndex("by_resortId_and_status", (q) => q.eq("resortId", resort._id).eq("status", "approved"))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 20) });
    return { ...result, page: await Promise.all(result.page.map((r) => presentStayReview(ctx, r))) };
  },
});

export const reply = mutation({
  args: { reviewId: v.id("stayReviews"), reply: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, resort } = await ownResort(ctx);
    const review = await ctx.db.get("stayReviews", args.reviewId);
    if (!review || review.resortId !== resort._id || review.status !== "approved") throw new ConvexError({ code: "stay_review_unavailable" });
    const text = args.reply.trim();
    if (text.length > 600 || (text.length > 0 && text.length < 2)) throw new ConvexError({ code: "invalid_reply" });
    await ctx.db.patch("stayReviews", review._id, text ? { reply: text, repliedAt: Date.now() } : { reply: undefined, repliedAt: undefined });
    await audit(ctx, { tenantId: resort.tenantId, actorId: me._id, action: text ? "stay_review.replied" : "stay_review.reply_removed", entity: "stayReviews", entityId: review._id, detail: text.slice(0, 120) });
    return null;
  },
});
