import { formatPeso } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission, requireProfile } from "./lib/auth";
import { idempotentMutation } from "./lib/idempotency";
import { addNotification } from "./lib/notifications";

/**
 * QR payments to send back (2026-12-10). Until a gateway is connected, "goes back to your GCash" means a
 * person sends it from Kadao's wallet. Every such refund is a row here (lib/refundTransfer.ts): waiting
 * until staff record the transfer reference, then the customer is told.
 */

const METHOD_NAME = { gcash: "GCash", maya: "Maya" } as const;

/** Waiting refunds oldest first; sent ones newest first. */
export const page = query({
  args: { status: v.union(v.literal("waiting"), v.literal("sent")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const me = await requirePermission(ctx, "refund:process");
    const result = await ctx.db.query("refundTransfers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      .order(status === "waiting" ? "asc" : "desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 50) });
    return {
      ...result,
      page: await Promise.all(result.page.map(async (r) => {
        const p = await ctx.db.get("profiles", r.profileId);
        const staff = r.sentBy ? await ctx.db.get("profiles", r.sentBy) : null;
        return {
          _id: r._id, at: r._creationTime, amount: r.amount, method: r.method, paidReference: r.paidReference, reason: r.reason, status: r.status,
          profileId: r.profileId, name: p?.name ?? "Deleted account", phone: p?.phone ?? null, email: p?.username.includes("@") ? p.username : null,
          reference: r.reference ?? null, sentAt: r.sentAt ?? null, sentBy: staff?.name ?? null,
        };
      })),
    };
  },
});

/** The customer's own refunds on their way back to GCash or Maya, newest first. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const rows = await ctx.db.query("refundTransfers").withIndex("by_profileId_and_status", (q) => q.eq("profileId", me._id)).take(200);
    return rows.sort((a, b) => b._creationTime - a._creationTime).slice(0, 20)
      .map((r) => ({ _id: r._id, at: r._creationTime, amount: r.amount, method: r.method, reason: r.reason, status: r.status, reference: r.reference ?? null, sentAt: r.sentAt ?? null }));
  },
});

/** Record that the money was sent back by hand, with the wallet's transfer reference. */
export const send = idempotentMutation("refundTransfers.send", {
  permission: "refund:process",
  args: { transferId: v.id("refundTransfers"), reference: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "refund:process");
    const r = await ctx.db.get("refundTransfers", args.transferId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "request_not_found" });
    if (r.status !== "waiting") throw new ConvexError({ code: "refund_not_open" });
    if (r.profileId === me._id) throw new ConvexError({ code: "own_payment" });
    const reference = args.reference.trim();
    if (reference.length < 3 || reference.length > 80) throw new ConvexError({ code: "invalid_reference" });
    await ctx.db.patch("refundTransfers", r._id, { status: "sent", reference, sentBy: me._id, sentAt: Date.now() });
    await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "refund.sent_back", entity: "refundTransfers", entityId: r._id, detail: `${formatPeso(r.amount)} by ${METHOD_NAME[r.method]} for ${r.paidReference}, ref ${reference}` });
    await addNotification(ctx, {
      tenantId: r.tenantId, profileId: r.profileId, type: "system", title: "Refund sent",
      body: `We sent ${formatPeso(r.amount)} back to your ${METHOD_NAME[r.method]} (${r.reason}). Reference: ${reference}.`, bookingId: null, read: false,
    });
    return null;
  },
});
