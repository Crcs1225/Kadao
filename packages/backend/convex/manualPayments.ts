import { formatPeso, splitCheckout } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { unpaidExpiresAt } from "./lib/bookingRules";
import { spendableCredit } from "./lib/ledger";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { notifyActiveRoles } from "./lib/notify";
import { privateMediaUrl } from "./lib/privateMedia";
import { manualReference, oweRefund } from "./lib/refundTransfer";
import { configToday } from "./lib/tenant";
import { attachOwnedUpload } from "./media";
import { manualPaymentSubject, qrAccount } from "./schema";
import { payRideFee, rideAmountDue } from "./bookings";
import { payStay, stayPayable } from "./lib/stays";
import { orderPayable, payOrder } from "./restaurantOrders";
import { eventPayable, payEvent } from "./restaurantEvents";
import { addNotification } from "./lib/notifications";
import { requireInTown } from "./lib/town";
import { guidePayable, payGuideFee } from "./guideFees";

/**
 * Manual QR payments (decided 2026-12-07, until a payment gateway is connected).
 *
 * 1. The Super Admin uploads Kadao's GCash and Maya QR codes (`setAccount`).
 * 2. At checkout the customer pays the amount shown by scanning the QR in their own wallet app, then
 *    sends the wallet's reference number, and optionally a screenshot (`submit`).
 * 3. An admin checks the wallet and confirms (`confirm`: the booking is then paid through the same
 *    code as a gateway payment, so dispatch, holds and payouts work unchanged), rejects it when the money
 *    is not there (`reject`), or sends it back when it is there but cannot be used (`sendBack`).
 *
 * While a payment waits for the admin, the booking does not expire. Refunds to "the original method"
 * are sent back by hand from Kadao's wallet (refundTransfers.ts lists them until they are sent).
 */

type Subject = Infer<typeof manualPaymentSubject>;
type Method = "gcash" | "maya";
const METHOD_NAME: Record<Method, string> = { gcash: "GCash", maya: "Maya" };
const MIN = 60_000;

function cleanReference(raw: string) {
  const reference = raw.trim().replace(/\s+/g, " ").toUpperCase();
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{4,38}[A-Za-z0-9]$/.test(reference)) throw new ConvexError({ code: "invalid_payment_reference" });
  return reference;
}

async function tenantOf(ctx: QueryCtx, tenantId: Id<"tenants">) {
  const tenant = await ctx.db.get("tenants", tenantId);
  if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
  return tenant;
}

/** The customer's own booking behind a subject, checked payable now; returns what to send by QR. */
async function amountDue(ctx: QueryCtx, me: Doc<"profiles">, subject: Subject): Promise<{ due: number; label: string }> {
  const notFound = new ConvexError({ code: "booking_not_found" });
  const now = Date.now();
  switch (subject.kind) {
    case "booking": {
      const b = await ctx.db.get("bookings", subject.id);
      if (!b || b.touristId !== me._id) throw notFound;
      if (b.status !== "pending_payment") throw new ConvexError({ code: "already_paid" });
      const { queue } = await configToday(ctx, b.tenantId);
      if (now >= unpaidExpiresAt(b, queue.payWithinMinutes)) throw new ConvexError({ code: "booking_expired" });
      return { due: (await rideAmountDue(ctx, me, b)).due, label: `${b.kind === "tour" ? "Tour" : "Ride"} ${b.tripCode}` };
    }
    case "stay": {
      const b = await ctx.db.get("resortBookings", subject.id);
      if (!b || b.touristId !== me._id) throw notFound;
      const { resort, businessShare, kadaoFee } = await stayPayable(ctx, b);
      return { due: splitCheckout({ businessShare, kadaoFee, credit: await spendableCredit(ctx, me._id) }).charged, label: `Stay deposit, ${resort.name}` };
    }
    case "restaurantOrder": {
      const o = await ctx.db.get("restaurantOrders", subject.id);
      if (!o || o.touristId !== me._id) throw notFound;
      const { r, rules, businessShare, kadaoFee } = await orderPayable(ctx, o);
      if (Date.parse(`${o.date}T${o.time}:00+08:00`) < now + rules.payCutoffMinutes * MIN) throw new ConvexError({ code: "order_too_late" });
      return { due: splitCheckout({ businessShare, kadaoFee, credit: await spendableCredit(ctx, me._id) }).charged, label: `Order ${o.code}, ${r.name}` };
    }
    case "guide": {
      const b = await ctx.db.get("guideBookings", subject.id);
      if (!b || b.touristId !== me._id) throw notFound;
      const { kadaoFee } = await guidePayable(ctx, b);
      return { due: splitCheckout({ businessShare: 0, kadaoFee, credit: await spendableCredit(ctx, me._id) }).charged, label: `Guide fee, ${b.date}` };
    }
    case "event": {
      const e = await ctx.db.get("restaurantEvents", subject.id);
      if (!e || e.touristId !== me._id) throw notFound;
      const { r, businessShare, kadaoFee } = await eventPayable(ctx, e);
      return { due: splitCheckout({ businessShare, kadaoFee, credit: await spendableCredit(ctx, me._id) }).charged, label: `Event deposit, ${r.name}` };
    }
  }
}

/** A short name for the admin's list (no ownership check: the admin reads any booking of the town). */
async function subjectLabel(ctx: QueryCtx, subject: Subject) {
  switch (subject.kind) {
    case "guide": {
      const b = await ctx.db.get("guideBookings", subject.id);
      return b ? `Guide fee, ${b.date}` : "Guide fee";
    }
    case "booking": {
      const b = await ctx.db.get("bookings", subject.id);
      return b ? `${b.kind === "tour" ? "Tour" : "Ride"} ${b.tripCode}` : "Ride";
    }
    case "stay": {
      const b = await ctx.db.get("resortBookings", subject.id);
      const resort = b ? await ctx.db.get("resorts", b.resortId) : null;
      return b ? `Stay deposit, ${resort?.name ?? "place"} (${b.checkIn})` : "Stay deposit";
    }
    case "restaurantOrder": {
      const o = await ctx.db.get("restaurantOrders", subject.id);
      const r = o ? await ctx.db.get("restaurants", o.restaurantId) : null;
      return o ? `Order ${o.code}, ${r?.name ?? "restaurant"}` : "Restaurant order";
    }
    case "event": {
      const e = await ctx.db.get("restaurantEvents", subject.id);
      const r = e ? await ctx.db.get("restaurants", e.restaurantId) : null;
      return e ? `Event deposit, ${r?.name ?? "restaurant"} (${e.date})` : "Event deposit";
    }
  }
}

async function tellCustomer(ctx: MutationCtx, row: Doc<"manualPayments">, title: string, body: string) {
  await addNotification(ctx, {
    tenantId: row.tenantId, profileId: row.profileId, type: row.subject.kind === "booking" ? "booking" : "system", title, body,
    bookingId: row.subject.kind === "booking" ? row.subject.id : null,
  });
}

// ───────────────────────── customer ─────────────────────────

/** The wallets the customer can pay by QR (empty: QR payments are not set up). */
export const options = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const tenant = await tenantOf(ctx, me.tenantId);
    const out = [];
    for (const method of ["gcash", "maya"] as const) {
      const account = tenant.qrPayments?.[method];
      if (account) out.push({ method, name: METHOD_NAME[method], accountName: account.accountName, accountNumber: account.accountNumber, qrUrl: await ctx.storage.getUrl(account.qrId) });
    }
    return out;
  },
});

/** The customer's latest QR payment for a booking (to show "waiting for confirmation" or why it was rejected). */
export const forSubject = query({
  args: { subject: manualPaymentSubject },
  handler: async (ctx, { subject }) => {
    const me = await requirePermission(ctx, "booking:create");
    const row = await ctx.db.query("manualPayments").withIndex("by_subjectId", (q) => q.eq("subject.id", subject.id)).order("desc").first();
    if (!row || row.profileId !== me._id) return null;
    return { _id: row._id, status: row.status, method: row.method, amount: row.amount, reference: row.reference, reason: row.reason ?? null, submittedAt: row._creationTime, reviewedAt: row.reviewedAt ?? null };
  },
});

export const submit = mutation({
  args: { subject: manualPaymentSubject, method: v.union(v.literal("gcash"), v.literal("maya")), reference: v.string(), proofId: v.optional(v.id("_storage")) },
  returns: v.id("manualPayments"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const tenant = await tenantOf(ctx, me.tenantId);
    if (!tenant.qrPayments?.[args.method]) throw new ConvexError({ code: "manual_payments_unavailable" });
    const reference = cleanReference(args.reference);
    if (await manualPaymentWaiting(ctx, args.subject.id)) throw new ConvexError({ code: "manual_payment_pending" });
    const { due, label } = await amountDue(ctx, me, args.subject);
    // Nothing to send: the customer's credit covers it (the normal checkout confirms with credit).
    if (due <= 0) throw new ConvexError({ code: "nothing_to_pay" });
    // One wallet reference pays one booking: a second claim with the same number is someone's mistake (or worse).
    const sameReference = await ctx.db.query("manualPayments").withIndex("by_tenantId_and_reference", (q) => q.eq("tenantId", me.tenantId).eq("reference", reference)).take(20);
    if (sameReference.some((row) => row.method === args.method && row.status !== "rejected")) throw new ConvexError({ code: "payment_reference_used" });
    if (args.proofId) await attachOwnedUpload(ctx, args.proofId, me._id, "payment_proof");
    const id = await ctx.db.insert("manualPayments", {
      tenantId: me.tenantId, profileId: me._id, subject: args.subject, method: args.method, amount: due, reference,
      ...(args.proofId ? { proofId: args.proofId } : {}), status: "submitted",
    });
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "QR payment to confirm", `${label}: ${formatPeso(due)} by ${METHOD_NAME[args.method]}, reference ${reference}.`);
    return id;
  },
});

// ───────────────────────── admin ─────────────────────────

export const page = query({
  args: { status: v.union(v.literal("submitted"), v.literal("confirmed"), v.literal("rejected"), v.literal("returned")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const admin = await requirePermission(ctx, "payment:confirm");
    const result = await ctx.db.query("manualPayments")
      .withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", admin.tenantId).eq("status", status))
      // Oldest first while waiting (first come, first confirmed); newest first in the history.
      .order(status === "submitted" ? "asc" : "desc")
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 50) });
    return {
      ...result,
      page: await Promise.all(result.page.map(async (row) => {
        const customer = await ctx.db.get("profiles", row.profileId);
        const reviewer = row.reviewedBy ? await ctx.db.get("profiles", row.reviewedBy) : null;
        return {
          _id: row._id, status: row.status, method: row.method, methodName: METHOD_NAME[row.method], amount: row.amount, reference: row.reference,
          submittedAt: row._creationTime, reviewedAt: row.reviewedAt ?? null, reviewer: reviewer?.name ?? null, reason: row.reason ?? null,
          customer: customer ? { name: customer.name, phone: customer.phone } : null,
          what: await subjectLabel(ctx, row.subject), kind: row.subject.kind,
          proofUrl: row.proofId ? await privateMediaUrl(ctx, row.proofId) : null,
        };
      })),
    };
  },
});

async function waitingRow(ctx: MutationCtx, admin: Doc<"profiles">, id: Id<"manualPayments">) {
  const row = await ctx.db.get("manualPayments", id);
  requireInTown(row, admin, "payment_not_found");
  if (row.status !== "submitted") throw new ConvexError({ code: "payment_already_reviewed" });
  return row;
}

/** The admin found the money in Kadao's wallet: the booking is paid as if by the gateway. */
export const confirm = mutation({
  args: { paymentId: v.id("manualPayments") },
  returns: v.null(),
  handler: async (ctx, { paymentId }) => {
    const admin = await requirePermission(ctx, "payment:confirm");
    const row = await waitingRow(ctx, admin, paymentId);
    // Someone who is both a customer and staff cannot confirm their own payment.
    if (row.profileId === admin._id) throw new ConvexError({ code: "own_payment" });
    const customer = await ctx.db.get("profiles", row.profileId);
    if (!customer) throw new ConvexError({ code: "payment_not_found" });
    const manual = { amount: row.amount, reference: row.reference };
    const pay = { method: row.method, manual };
    const notPayable = new ConvexError({ code: "manual_payment_not_payable" });
    switch (row.subject.kind) {
      case "booking": {
        const b = await ctx.db.get("bookings", row.subject.id);
        if (!b || b.status !== "pending_payment") throw notPayable;
        await payRideFee(ctx, customer, b, pay);
        break;
      }
      case "stay": {
        const b = await ctx.db.get("resortBookings", row.subject.id);
        if (!b) throw notPayable;
        await payStay(ctx, customer, b, pay);
        break;
      }
      case "restaurantOrder": {
        const o = await ctx.db.get("restaurantOrders", row.subject.id);
        if (!o || o.status !== "pending_payment") throw notPayable;
        await payOrder(ctx, customer, o, pay);
        break;
      }
      case "guide": {
        const b = await ctx.db.get("guideBookings", row.subject.id);
        if (!b) throw notPayable;
        await payGuideFee(ctx, customer, b, pay);
        break;
      }
      case "event": {
        const e = await ctx.db.get("restaurantEvents", row.subject.id);
        if (!e) throw notPayable;
        await payEvent(ctx, customer, e, pay);
        break;
      }
    }
    await ctx.db.patch("manualPayments", row._id, { status: "confirmed", reviewedBy: admin._id, reviewedAt: Date.now() });
    await tellCustomer(ctx, row, "Payment confirmed", `We received your ${formatPeso(row.amount)} ${METHOD_NAME[row.method]} payment (reference ${row.reference}).`);
    await audit(ctx, { tenantId: row.tenantId, actorId: admin._id, action: "manual_payment.confirm", entity: "manualPayments", entityId: row._id, detail: `${row.method} ${row.reference} ${row.amount}` });
    return null;
  },
});

/** The money is not in the wallet (or does not match): the customer is told why and may send again. */
export const reject = mutation({
  args: { paymentId: v.id("manualPayments"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, { paymentId, reason: raw }) => {
    const admin = await requirePermission(ctx, "payment:confirm");
    const row = await waitingRow(ctx, admin, paymentId);
    const reason = raw.trim();
    if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
    await ctx.db.patch("manualPayments", row._id, { status: "rejected", reviewedBy: admin._id, reviewedAt: Date.now(), reason });
    await freeUnpaidStay(ctx, row);
    await tellCustomer(ctx, row, "Payment not confirmed", `Your ${METHOD_NAME[row.method]} payment (reference ${row.reference}) could not be confirmed: ${reason} If you sent the money, reply through Help with a screenshot.`);
    await audit(ctx, { tenantId: row.tenantId, actorId: admin._id, action: "manual_payment.reject", entity: "manualPayments", entityId: row._id, detail: reason });
    return null;
  },
});

/** A stay or guided tour whose time to pay ran out while its QR payment was being checked is freed now. */
async function freeUnpaidStay(ctx: MutationCtx, row: Doc<"manualPayments">) {
  if (row.subject.kind === "stay") await ctx.scheduler.runAfter(0, internal.resorts.expireUnpaidStay, { resortBookingId: row.subject.id });
  if (row.subject.kind === "guide") await ctx.scheduler.runAfter(0, internal.guideFees.expireUnpaid, { guideBookingId: row.subject.id });
}

/**
 * The money arrived but the booking cannot use it (the amount changed, the place closed, it was cancelled
 * or is too late): it becomes a refund for staff to send back. The customer is told and may pay again.
 */
export const sendBack = mutation({
  args: { paymentId: v.id("manualPayments"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, { paymentId, reason: raw }) => {
    const admin = await requirePermission(ctx, "payment:confirm");
    const row = await waitingRow(ctx, admin, paymentId);
    if (row.profileId === admin._id) throw new ConvexError({ code: "own_payment" });
    const reason = raw.trim();
    if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
    await ctx.db.patch("manualPayments", row._id, { status: "returned", reviewedBy: admin._id, reviewedAt: Date.now(), reason });
    await oweRefund(ctx, {
      tenantId: row.tenantId, profileId: row.profileId, method: row.method, amount: row.amount, paidReference: manualReference(row.method, row),
      reason: `${await subjectLabel(ctx, row.subject)}: payment not used`,
    });
    await freeUnpaidStay(ctx, row);
    await tellCustomer(ctx, row, "Payment on its way back", `We received your ${formatPeso(row.amount)} ${METHOD_NAME[row.method]} payment (reference ${row.reference}) but could not use it: ${reason} We are sending it back and will tell you when it is sent.`);
    await audit(ctx, { tenantId: row.tenantId, actorId: admin._id, action: "manual_payment.send_back", entity: "manualPayments", entityId: row._id, detail: `${row.method} ${row.reference} ${row.amount}: ${reason}` });
    return null;
  },
});

// ───────────────────────── super admin: the QR codes ─────────────────────────

export const accounts = query({
  args: {},
  handler: async (ctx) => {
    const admin = await requirePermission(ctx, "payment:configure");
    const tenant = await tenantOf(ctx, admin.tenantId);
    return await Promise.all((["gcash", "maya"] as const).map(async (method) => {
      const account = tenant.qrPayments?.[method];
      return { method, name: METHOD_NAME[method], account: account ? { accountName: account.accountName, accountNumber: account.accountNumber, qrUrl: await ctx.storage.getUrl(account.qrId) } : null };
    }));
  },
});

export const setAccount = mutation({
  args: { method: v.union(v.literal("gcash"), v.literal("maya")), qrId: v.optional(v.id("_storage")), accountName: v.string(), accountNumber: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requirePermission(ctx, "payment:configure");
    const tenant = await tenantOf(ctx, admin.tenantId);
    const current = tenant.qrPayments?.[args.method];
    const accountName = args.accountName.trim();
    const accountNumber = args.accountNumber.replace(/\s+/g, "");
    if (accountName.length < 2 || accountName.length > 80) throw new ConvexError({ code: "invalid_account_name" });
    if (!/^\+?[0-9-]{7,20}$/.test(accountNumber)) throw new ConvexError({ code: "invalid_account_number" });
    const qrId = args.qrId ?? current?.qrId;
    if (!qrId) throw new ConvexError({ code: "qr_code_required" });
    if (args.qrId && args.qrId !== current?.qrId) {
      await attachOwnedUpload(ctx, args.qrId, admin._id, "payment_qr");
      if (current) await ctx.storage.delete(current.qrId);
    }
    const account: Infer<typeof qrAccount> = { qrId, accountName, accountNumber };
    await ctx.db.patch("tenants", tenant._id, { qrPayments: { ...tenant.qrPayments, [args.method]: account } });
    await audit(ctx, { tenantId: tenant._id, actorId: admin._id, action: "manual_payment.set_account", entity: "tenants", entityId: tenant._id, detail: `${args.method} ${accountName} ${accountNumber}` });
    return null;
  },
});

export const removeAccount = mutation({
  args: { method: v.union(v.literal("gcash"), v.literal("maya")) },
  returns: v.null(),
  handler: async (ctx, { method }) => {
    const admin = await requirePermission(ctx, "payment:configure");
    const tenant = await tenantOf(ctx, admin.tenantId);
    const current = tenant.qrPayments?.[method];
    if (!current) return null;
    const rest = { ...tenant.qrPayments };
    delete rest[method];
    await ctx.db.patch("tenants", tenant._id, { qrPayments: rest });
    await ctx.storage.delete(current.qrId);
    await audit(ctx, { tenantId: tenant._id, actorId: admin._id, action: "manual_payment.remove_account", entity: "tenants", entityId: tenant._id, detail: method });
    return null;
  },
});
