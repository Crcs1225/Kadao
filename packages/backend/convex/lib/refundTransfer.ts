import { formatPeso } from "@kadao/core";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { notifyActiveRoles } from "./notify";

/** Payments an admin confirmed by hand carry this prefix (gateway.manualReference). */
const QR_PREFIX = "QR-";
export const manualReference = (method: string, manual: { reference: string }) => `${QR_PREFIX}${method.toUpperCase()}-${manual.reference}`;

/**
 * Money going back to the GCash or Maya it was paid with. A QR payment has no gateway to send it: it
 * becomes a task for staff (Refunds → To send back) until someone sends it and records the reference.
 * Simulated demo payments moved no money, so there is nothing to send.
 */
export async function oweRefund(ctx: MutationCtx, r: {
  tenantId: Id<"tenants">;
  profileId: Id<"profiles">;
  method: Doc<"gatewayCharges">["method"] | Doc<"payments">["method"];
  amount: number;
  /** The original payment's reference: how staff find the sender in Kadao's wallet. */
  paidReference: string;
  reason: string;
}) {
  if (r.amount <= 0 || !r.paidReference.startsWith(QR_PREFIX) || (r.method !== "gcash" && r.method !== "maya")) return;
  await ctx.db.insert("refundTransfers", { tenantId: r.tenantId, profileId: r.profileId, method: r.method, amount: r.amount, paidReference: r.paidReference, reason: r.reason, status: "waiting" });
  await notifyActiveRoles(ctx, r.tenantId, ["admin", "super_admin", "accountant"], "Refund to send", `${r.reason}: send ${formatPeso(r.amount)} back by ${r.method === "gcash" ? "GCash" : "Maya"} (paid with ${r.paidReference}). See Refunds.`);
}
