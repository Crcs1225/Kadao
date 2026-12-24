import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

const BATCH = 100;

export async function deleteBugReport(ctx: MutationCtx, report: Doc<"bugReports">) {
  for (const id of report.photoIds) await ctx.storage.delete(id);
  await ctx.db.delete("bugReports", report._id);
}

/** Everything a deleted account reported, in batches. */
export async function deleteBugReportsOf(ctx: MutationCtx, reporterId: Id<"profiles">) {
  const rows = await ctx.db.query("bugReports").withIndex("by_reporterId", (q) => q.eq("reporterId", reporterId)).take(BATCH);
  for (const row of rows) await deleteBugReport(ctx, row);
  if (rows.length === BATCH) await ctx.scheduler.runAfter(0, internal.bugReports.purgeDeletedAccount, { reporterId });
}
