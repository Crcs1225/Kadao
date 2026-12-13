import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * One more public submission for a town today, unless `max` was reached (then false and nothing changes).
 * One small row per town, kind and day, instead of reading the day's rows on every call.
 */
export async function takeDailySlot(ctx: MutationCtx, tenantId: Id<"tenants">, key: string, day: string, max: number) {
  const row = await ctx.db.query("dailyCounters").withIndex("by_tenantId_and_key_and_day", (q) => q.eq("tenantId", tenantId).eq("key", key).eq("day", day)).unique();
  if ((row?.count ?? 0) >= max) return false;
  if (row) await ctx.db.patch("dailyCounters", row._id, { count: row.count + 1 });
  else await ctx.db.insert("dailyCounters", { tenantId, key, day, count: 1 });
  return true;
}

/** A Philippine mobile as Kadao stores it: digits only, "+639…" written as "09…", so one phone is one number. */
export const phMobile = (raw: string) => {
  const digits = raw.replace(/[\s().-]/g, "");
  return digits.startsWith("+639") ? `0${digits.slice(3)}` : digits;
};

/** Counters only matter on their day: delete a kind's rows from before yesterday. */
export async function purgeDailyCounters(ctx: MutationCtx, tenantId: Id<"tenants">, key: string, beforeDay: string) {
  const old = await ctx.db.query("dailyCounters").withIndex("by_tenantId_and_key_and_day", (q) => q.eq("tenantId", tenantId).eq("key", key).lt("day", beforeDay)).take(500);
  for (const row of old) await ctx.db.delete("dailyCounters", row._id);
}
