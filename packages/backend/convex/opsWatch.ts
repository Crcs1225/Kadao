import { CHARTER_DUE_MS } from "@kadao/core";
import { v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { isBookedCharter, manilaWhen } from "./lib/dispatch";
import { notifyActiveRoles } from "./lib/notify";
import { localDate } from "./lib/time";
import { unscannedStays, unscannedTours } from "./checkIns";

/**
 * R-04 alerts (2026-12-10): every 10 minutes, tell the admins once about anything that needs a person,
 * so a stuck booking is not first noticed by a tourist's complaint:
 * - a booked ride still without a driver an hour before pickup (half an hour before pickup it is
 *   cancelled and refunded, so this leaves time to call a driver), or any other paid trip 15 minutes
 *   after drivers could first take it;
 * - a GCash/Maya QR payment waiting more than 30 minutes for confirmation;
 * - a trip with a driver that was never started (2 hours after pickup) or never ended (18 hours after);
 * - a refund not sent back to the customer's wallet, or a cash-out not answered, after a day;
 * - an SOS nobody acknowledged after 5 minutes;
 * - a serious report still open after 24 hours;
 * - a Kadao guest's stay over but never scanned in (the place forgot, or the guest never came): its deposit is held.
 * - a guided tour whose day passed but was never scanned in.
 * Each alert goes out once (opsAlerts); records older than 30 days are dropped.
 */

const MIN = 60_000;
const LIMIT = 200;
export const OPS_LIMITS = { noDriverMs: 15 * MIN, qrWaitMs: 30 * MIN, sosMs: 5 * MIN, seriousReportMs: 24 * 60 * MIN, notStartedMs: 120 * MIN, notEndedMs: 18 * 60 * MIN, refundMs: 24 * 60 * MIN } as const;

async function once(ctx: MutationCtx, tenantId: Id<"tenants">, key: string, title: string, body: string, sms = false) {
  if (await ctx.db.query("opsAlerts").withIndex("by_key", (q) => q.eq("key", key)).first()) return false;
  await ctx.db.insert("opsAlerts", { tenantId, key });
  await notifyActiveRoles(ctx, tenantId, ["admin", "super_admin"], title, body, undefined, sms);
  return true;
}

export const check = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    let sent = 0;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      const tenantId = tenant._id;
      const offering = await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "offering")).take(LIMIT);
      for (const b of offering) {
        const booked = isBookedCharter(b);
        if (now < (booked ? b.pickupAt - CHARTER_DUE_MS : Math.max(b.pickupAt ?? 0, b._creationTime) + OPS_LIMITS.noDriverMs)) continue;
        const when = booked ? ` is at ${manilaWhen(b.pickupAt)} and` : "";
        if (await once(ctx, tenantId, `no_driver:${b._id}`, "No driver yet", `Trip ${b.tripCode} (${b.pickup})${when} still has no driver. Call a driver now: without one it is cancelled and refunded.`)) sent++;
      }
      for (const status of ["accepted", "in_progress"] as const) {
        const trips = await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", status)).take(LIMIT);
        for (const b of trips) {
          const from = Math.max(b.pickupAt ?? 0, b.assignedAt ?? b._creationTime);
          if (status === "accepted" && now > from + OPS_LIMITS.notStartedMs) {
            if (await once(ctx, tenantId, `not_started:${b._id}`, "Trip not started", `Trip ${b.tripCode} (${b.pickup}) has a driver but was never started. Call the driver and the passenger. If the passenger's phone is off, start it on Safety reports.`)) sent++;
          } else if (status === "in_progress" && now > Math.max(from, b.charter?.returnAt ?? 0) + OPS_LIMITS.notEndedMs) {
            if (await once(ctx, tenantId, `not_ended:${b._id}`, "Trip not ended", `Trip ${b.tripCode} (${b.pickup}) was never ended. Ask the driver to end it: they are paid only for ended trips.`)) sent++;
          }
        }
      }
      const toSend = await ctx.db.query("refundTransfers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "waiting")).take(LIMIT);
      const cashOuts = await ctx.db.query("refundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "requested")).take(LIMIT);
      for (const r of [...toSend, ...cashOuts]) {
        if (now - r._creationTime < OPS_LIMITS.refundMs) continue;
        if (await once(ctx, tenantId, `refund:${r._id}`, "Refund still not sent", "A customer has waited more than a day for their money. Open Refunds.")) sent++;
      }
      const qr = await ctx.db.query("manualPayments").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "submitted")).take(LIMIT);
      for (const p of qr) {
        if (now - p._creationTime < OPS_LIMITS.qrWaitMs) continue;
        if (await once(ctx, tenantId, `qr:${p._id}`, "QR payment waiting", `A ${p.method === "gcash" ? "GCash" : "Maya"} payment (ref ${p.reference}) has waited ${Math.round((now - p._creationTime) / MIN)} minutes. Confirm or reject it on the Payments page.`)) sent++;
      }
      const sos = await ctx.db.query("sosEvents").withIndex("by_tenantId_and_acknowledgedAt", (q) => q.eq("tenantId", tenantId).eq("acknowledgedAt", undefined)).take(LIMIT);
      for (const e of sos) {
        if (now - e._creationTime < OPS_LIMITS.sosMs) continue;
        if (await once(ctx, tenantId, `sos:${e._id}`, "SOS not acknowledged", "An SOS has not been acknowledged for 5 minutes. Open Safety reports and call the person now.", true)) sent++;
      }
      const serious = await ctx.db.query("reports").withIndex("by_tenantId_and_status_and_serious", (q) => q.eq("tenantId", tenantId).eq("status", "open").eq("serious", true)).take(LIMIT);
      for (const r of serious) {
        if (now - r._creationTime < OPS_LIMITS.seriousReportMs) continue;
        if (await once(ctx, tenantId, `report:${r._id}`, "Serious report still open", "A serious report has been open for more than a day. Read it on Safety reports.")) sent++;
      }
      for (const s of await unscannedStays(ctx, tenantId, localDate(now))) {
        if (await once(ctx, tenantId, `unscanned_stay:${s._id}`, "Stay never scanned in", `A stay that ended ${s.checkOut} was never scanned in, so the place is not paid yet. Ask the guest if they stayed, then complete it in Refunds.`)) sent++;
      }
      for (const b of await unscannedTours(ctx, tenantId, localDate(now))) {
        if (await once(ctx, tenantId, `unscanned_tour:${b._id}`, "Tour never scanned in", `A guided tour on ${b.date} was never scanned in, so it is still open. Ask the tourist and the guide, then close it in Refunds, Stay deposits, Never scanned in.`)) sent++;
      }
    }
    // Keep the dedupe table small.
    const old = await ctx.db.query("opsAlerts").order("asc").take(LIMIT);
    for (const row of old) if (now - row._creationTime > 30 * 24 * 60 * MIN) await ctx.db.delete("opsAlerts", row._id);
    return sent;
  },
});
