import { v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { notifyActiveRoles } from "./lib/notify";

/**
 * R-04 alerts (2026-12-10): every 10 minutes, tell the admins once about anything that needs a person,
 * so a stuck booking is not first noticed by a tourist's complaint:
 * - a paid ride or tour still without a driver 15 minutes after it was due;
 * - a GCash/Maya QR payment waiting more than 30 minutes for confirmation;
 * - an SOS nobody acknowledged after 5 minutes;
 * - a serious report still open after 24 hours.
 * Each alert goes out once (opsAlerts); records older than 30 days are dropped.
 */

const MIN = 60_000;
const LIMIT = 200;
export const OPS_LIMITS = { noDriverMs: 15 * MIN, qrWaitMs: 30 * MIN, sosMs: 5 * MIN, seriousReportMs: 24 * 60 * MIN } as const;

async function once(ctx: MutationCtx, tenantId: Id<"tenants">, key: string, title: string, body: string) {
  if (await ctx.db.query("opsAlerts").withIndex("by_key", (q) => q.eq("key", key)).first()) return false;
  await ctx.db.insert("opsAlerts", { tenantId, key });
  await notifyActiveRoles(ctx, tenantId, ["admin", "super_admin"], title, body);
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
        const due = Math.max(b.pickupAt ?? 0, b._creationTime);
        if (now - due < OPS_LIMITS.noDriverMs) continue;
        if (await once(ctx, tenantId, `no_driver:${b._id}`, "No driver yet", `Trip ${b.tripCode} (${b.pickup}) has had no driver for ${Math.round((now - due) / MIN)} minutes. Call online drivers or the tourist from the dispatcher board.`)) sent++;
      }
      const qr = await ctx.db.query("manualPayments").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "submitted")).take(LIMIT);
      for (const p of qr) {
        if (now - p._creationTime < OPS_LIMITS.qrWaitMs) continue;
        if (await once(ctx, tenantId, `qr:${p._id}`, "QR payment waiting", `A ${p.method === "gcash" ? "GCash" : "Maya"} payment (ref ${p.reference}) has waited ${Math.round((now - p._creationTime) / MIN)} minutes. Confirm or reject it in QR Payments.`)) sent++;
      }
      const sos = await ctx.db.query("sosEvents").withIndex("by_tenantId_and_acknowledgedAt", (q) => q.eq("tenantId", tenantId).eq("acknowledgedAt", undefined)).take(LIMIT);
      for (const e of sos) {
        if (now - e._creationTime < OPS_LIMITS.sosMs) continue;
        if (await once(ctx, tenantId, `sos:${e._id}`, "SOS not acknowledged", "An SOS has not been acknowledged for 5 minutes. Open Incidents and call the person now.")) sent++;
      }
      const serious = await ctx.db.query("reports").withIndex("by_tenantId_and_status_and_serious", (q) => q.eq("tenantId", tenantId).eq("status", "open").eq("serious", true)).take(LIMIT);
      for (const r of serious) {
        if (now - r._creationTime < OPS_LIMITS.seriousReportMs) continue;
        if (await once(ctx, tenantId, `report:${r._id}`, "Serious report still open", "A serious report has been open for more than a day. Review it in Incidents.")) sent++;
      }
    }
    // Keep the dedupe table small.
    const old = await ctx.db.query("opsAlerts").order("asc").take(LIMIT);
    for (const row of old) if (now - row._creationTime > 30 * 24 * 60 * MIN) await ctx.db.delete("opsAlerts", row._id);
    return sent;
  },
});
