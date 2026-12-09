import type { WithoutSystemFields } from "convex/server";

import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { smsEnabled, smsWorthy } from "../sms";

/**
 * Every in-app notice goes through here. When the person has the Kadao app on a phone (a push token),
 * the notice is also sent as a phone alert. Only then is an action scheduled, so a notice to someone
 * without the app costs no extra Convex call (free plan).
 */
export async function addNotification(ctx: MutationCtx, notice: WithoutSystemFields<Doc<"notifications">>) {
  const id = await ctx.db.insert("notifications", notice);
  const token = await ctx.db.query("pushTokens").withIndex("by_profileId", (q) => q.eq("profileId", notice.profileId)).first();
  if (token) await ctx.scheduler.runAfter(0, internal.push.send, { notificationId: id });
  // R-03: a ride or tour notice (driver assigned, arrived, cancelled, …) to someone without the app also
  // goes by SMS, once an SMS key is set. Chat messages and other notices stay in the app.
  else if (smsWorthy(notice) && smsEnabled()) await ctx.scheduler.runAfter(0, internal.sms.send, { notificationId: id });
  return id;
}
