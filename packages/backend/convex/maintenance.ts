import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { IDEMPOTENCY_TTL_MS } from "./lib/idempotency";

const BATCH = 500;

/** Delete idempotency keys older than a day, in batches. */
export const purgeIdempotencyKeys = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db.query("idempotencyKeys").withIndex("by_createdAt", (q) => q.lt("createdAt", Date.now() - IDEMPOTENCY_TTL_MS)).take(BATCH);
    for (const row of old) await ctx.db.delete("idempotencyKeys", row._id);
    if (old.length === BATCH) await ctx.scheduler.runAfter(0, internal.maintenance.purgeIdempotencyKeys, {});
    return null;
  },
});
