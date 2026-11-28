import { v } from "convex/values";

import { internalMutation } from "./_generated/server";

/** One createUser for every sign-in method; add a union member per method. */
export const createUser = internalMutation({
  args: {
    method: v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }),
  },
  returns: v.id("users"),
  handler: async (ctx) => {
    return await ctx.db.insert("users", {});
  },
});
