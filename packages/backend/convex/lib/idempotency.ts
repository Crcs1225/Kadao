import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v, type ObjectType, type PropertyValidators, type Value } from "convex/values";

import { mutation, type MutationCtx } from "../_generated/server";

/**
 * Idempotency keys for mutations that move money or create bookings. The client sends a fresh
 * random key per user action and resends the same key when it retries (lost response, double tap).
 * The first call runs and its result is stored; a repeat with the same key returns that result
 * instead of paying, refunding or creating twice. Without a key the mutation runs as before.
 *
 * Keys are scoped to the signed-in user and the function, so another user cannot read a stored
 * result by guessing a key. Failed calls store nothing (the transaction rolls back), so a retry
 * runs again. Stored keys are deleted after a day (crons.ts).
 */

const KEY = /^[A-Za-z0-9_-]{16,64}$/;
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

async function once<R>(ctx: MutationCtx, name: string, key: string | undefined, run: () => Promise<R>): Promise<R> {
  if (key === undefined) return await run();
  if (!KEY.test(key)) throw new ConvexError({ code: "invalid_idempotency_key" });
  const owner = (await getAuthUserId(ctx)) ?? "anonymous";
  const seen = await ctx.db.query("idempotencyKeys").withIndex("by_key", (q) => q.eq("key", key)).unique();
  if (seen) {
    // Same key reused for another call or by another user: refuse rather than leak or mix results.
    if (seen.owner !== owner || seen.fn !== name) throw new ConvexError({ code: "invalid_idempotency_key" });
    return seen.result as R;
  }
  const result = await run();
  await ctx.db.insert("idempotencyKeys", { key, owner, fn: name, result: (result ?? null) as Value, createdAt: Date.now() });
  return result;
}

/**
 * A public mutation that also accepts an optional `idempotencyKey` (see above). Same shape as
 * `mutation({ args, handler })`; the handler never sees the key.
 */
export function idempotentMutation<A extends PropertyValidators, R>(
  name: string,
  def: { args: A; handler: (ctx: MutationCtx, args: ObjectType<A>) => Promise<R> },
) {
  return mutation({
    args: { ...def.args, idempotencyKey: v.optional(v.string()) },
    handler: async (ctx, all) => {
      const { idempotencyKey, ...args } = all as ObjectType<A> & { idempotencyKey?: string };
      return await once(ctx, name, idempotencyKey, () => def.handler(ctx, args as unknown as ObjectType<A>));
    },
  });
}
