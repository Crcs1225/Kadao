import { assertCanAppend, balance, promoPart, replayPromo, type LedgerAmount } from "@kadao/core";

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

/** Every entry, oldest first. Only needed while the newest entry is from before promo credit was tracked. */
const replayed = async (ctx: QueryCtx, profileId: Id<"profiles">) =>
  replayPromo(await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).collect());

/** The credit, split into promo credit (pays bookings only) and the rest, which can be cashed out. */
export async function creditParts(ctx: QueryCtx, profileId: Id<"profiles">) {
  const total = await availableCredit(ctx, profileId);
  const latest = await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).order("desc").first();
  const promo = Math.min(total, latest ? latest.promoAfter ?? (await replayed(ctx, profileId)).promo : 0);
  return { balance: total, promo, cashable: total - promo };
}

/** Promo credit a booking was paid with and that has not come back yet. */
async function promoSpentOn(ctx: QueryCtx, profileId: Id<"profiles">, ref: string) {
  const rows = (await ctx.db.query("ledgerEntries").withIndex("by_profileId_and_ref", (q) => q.eq("profileId", profileId).eq("ref", ref)).collect())
    .filter((e) => e.kind === "debit_checkout" || e.kind === "credit_cancellation");
  if (rows.some((e) => e.promo === undefined)) return (await replayed(ctx, profileId)).spentOn.get(ref) ?? 0;
  return rows.reduce((sum, e) => sum + (e.kind === "debit_checkout" ? e.promo! : -e.promo!), 0);
}

/**
 * Credit a checkout may use: the balance minus a cash-out the customer asked for and staff have not
 * decided yet. Staff send that money by hand and then record it, so it must still be there.
 */
export async function spendableCredit(ctx: QueryCtx, profileId: Id<"profiles">): Promise<number> {
  const open = await ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", profileId))
    .filter((q) => q.eq(q.field("status"), "requested")).take(5);
  const held = open.reduce((sum, r) => sum + r.amount, 0);
  return Math.max(0, (await availableCredit(ctx, profileId)) - held);
}

/** Store the new balance alongside each immutable entry, retaining compatibility with legacy entries. */
export async function appendCredit(
  ctx: MutationCtx,
  entry: Omit<Doc<"ledgerEntries">, "_id" | "_creationTime" | "balanceAfter" | "promo" | "promoAfter">,
  previousBalance?: number,
) {
  const previous = previousBalance ?? await availableCredit(ctx, entry.profileId);
  const totals: LedgerAmount[] = [{ kind: "credit_promo", amount: previous }];
  assertCanAppend(totals, entry);
  const after = previous + balance([entry]);
  const before = await creditParts(ctx, entry.profileId);
  const promo = promoPart(before, entry, entry.kind === "credit_cancellation" ? await promoSpentOn(ctx, entry.profileId, entry.ref) : 0);
  const promoAfter = before.promo + (after < previous ? -promo : promo);
  await ctx.db.insert("ledgerEntries", { ...entry, balanceAfter: after, promo, promoAfter });
  // The staff balances list reads this instead of scanning the ledger.
  await ctx.db.patch("profiles", entry.profileId, { creditBalance: after, creditUpdatedAt: Date.now() });
}
