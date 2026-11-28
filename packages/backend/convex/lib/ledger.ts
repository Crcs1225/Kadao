import { assertCanAppend, balance, type LedgerAmount } from "@kadao/core";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export async function availableCredit(ctx: QueryCtx, profileId: Id<"profiles">): Promise<number> {
  let delta = 0;
  const entries = ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).order("desc");
  // Legacy rows are scanned until the first checkpoint is written. A legacy history larger
  // than Convex's transaction read budget needs a batched backfill before it can be read here.
  for await (const entry of entries) {
    if (entry.balanceAfter !== undefined) return entry.balanceAfter + delta;
    delta += balance([entry]);
  }
  return delta;
}

/** Store the new balance alongside each immutable entry, retaining compatibility with legacy entries. */
export async function appendCredit(
  ctx: MutationCtx,
  entry: Omit<Doc<"ledgerEntries">, "_id" | "_creationTime" | "balanceAfter">,
  previousBalance?: number,
) {
  const previous = previousBalance ?? await availableCredit(ctx, entry.profileId);
  const totals: LedgerAmount[] = [{ kind: "credit_promo", amount: previous }];
  assertCanAppend(totals, entry);
  await ctx.db.insert("ledgerEntries", { ...entry, balanceAfter: previous + balance([entry]) });
}
