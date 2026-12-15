import type { WithoutSystemFields } from "convex/server";

import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { emailEnabled } from "../email";
import { smsEnabled, smsWorthy } from "../sms";

/**
 * Who and what. A plain notice from Kadao unless it is about a booking (`type`, `bookingId`).
 * `email`: true sends it by email too even to someone with the app (staff alerts); false never does (small progress steps).
 * `sms`: true texts it even to someone with the app (an SOS).
 */
type Notice = Pick<Doc<"notifications">, "tenantId" | "profileId" | "title" | "body"> & Partial<Omit<WithoutSystemFields<Doc<"notifications">>, "read">> & { email?: boolean; sms?: boolean };

/**
 * Every in-app notice goes through here. When the person has the Kadao app on a phone (a push token),
 * the notice is also sent as a phone alert. Without the
 * app it goes by SMS (rides) or email, and it always stays in the list on their Updates page.
 */
/** A notice about a booking to one person, or to nobody when `profileId` is empty (a place without an owner). */
export async function notifyBooking(ctx: MutationCtx, tenantId: Doc<"notifications">["tenantId"], profileId: Doc<"notifications">["profileId"] | null | undefined, title: string, body: string, email?: boolean) {
  if (profileId) await addNotification(ctx, { tenantId, profileId, type: "booking", title, body, email });
}

export async function addNotification(ctx: MutationCtx, { type = "system", bookingId = null, email, sms: text = false, ...to }: Notice) {
  const notice = { ...to, type, bookingId, read: false };
  const id = await ctx.db.insert("notifications", notice);
  const token = await ctx.db.query("pushTokens").withIndex("by_profileId", (q) => q.eq("profileId", notice.profileId)).first();
  if (token) await ctx.scheduler.runAfter(0, internal.push.send, { notificationId: id });
  const sms = (text || (!token && smsWorthy(notice))) && smsEnabled();
  // R-03: a ride or tour notice (driver assigned, arrived, cancelled, …) to someone without the app also
  // goes by SMS, once an SMS key is set. Chat messages and other notices stay in the app.
  if (sms) await ctx.scheduler.runAfter(0, internal.sms.send, { notificationId: id });
  // Everyone else hears by email, so nothing that matters waits for them to open the website.
  const mail = email ?? (!token && !sms && type !== "promotion" && !notice.chat);
  if (mail && emailEnabled()) await ctx.scheduler.runAfter(0, internal.email.send, { notificationId: id });
  return id;
}
