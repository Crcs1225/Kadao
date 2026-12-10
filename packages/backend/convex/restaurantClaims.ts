import { attachOwnedUpload } from "./media";
import { CLAIM_REASON_LABEL, claimProblems, MAX_CLAIM_PHOTOS } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { notifyActiveRoles } from "./lib/notify";
import { METHOD_LABEL, refundAfterRelease } from "./lib/gateway";
import { configToday, operationsVersionInForce } from "./lib/tenant";
import { localDate } from "./lib/time";
import { privateMediaUrl } from "./lib/privateMedia";
import { addNotification } from "./lib/notifications";

/**
 * P2-14 refund claims on served restaurant orders (docs/roadmap/phase-2-expand-bolinao.md).
 *
 * The customer files one claim per order within the claim window: reason, amount (at most the
 * items total) and photos. The restaurant answers with a refund (gateway, back to the customer's
 * method; the restaurant owes it from its next payout), "refunded in person" (no money moves in
 * Kadao; closes when the customer confirms or the time passes) or a decline. A declined, unanswered
 * or disputed claim can be escalated to the Kadao admin, whose decision is final and audited.
 * Photos are private: only the customer, that restaurant and the admin get their links.
 */

const HOUR_MS = 60 * 60 * 1000;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const reason = v.union(v.literal("missing_item"), v.literal("wrong_item"), v.literal("quality"), v.literal("other"));
const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function notify(ctx: MutationCtx, tenantId: Id<"tenants">, profileId: Id<"profiles"> | null | undefined, title: string, body: string) {
  if (profileId) await addNotification(ctx, { tenantId, profileId, type: "booking", title, body, bookingId: null, read: false });
}

const notifyAdmins = (ctx: MutationCtx, tenantId: Id<"tenants">, title: string, body: string) =>
  notifyActiveRoles(ctx, tenantId, ["admin", "super_admin"], title, body);

/** Each claim can attach up to four of the caller's outstanding image uploads. */
async function checkPhotos(ctx: MutationCtx, profileId: Id<"profiles">, ids: Id<"_storage">[]) {
  if (ids.length > MAX_CLAIM_PHOTOS || new Set(ids).size !== ids.length) throw new ConvexError({ code: "invalid_photo" });
  for (const id of ids) {
    const meta = await ctx.db.system.get(id);
    if (!meta || !meta.contentType?.startsWith("image/") || meta.size > MAX_PHOTO_BYTES) throw new ConvexError({ code: "invalid_photo" });
    await attachOwnedUpload(ctx, id, profileId, "restaurant_claim");
  }
  return ids;
}

const photoUrls = async (ctx: QueryCtx, ids: Id<"_storage">[]) =>
  (await Promise.all(ids.map((id) => privateMediaUrl(ctx, id)))).filter((u): u is string => u !== null);

/** The claim as its customer, its restaurant or the admin sees it (with photo links). */
async function present(ctx: QueryCtx, c: Doc<"restaurantClaims">) {
  const order = await ctx.db.get("restaurantOrders", c.orderId);
  const restaurant = await ctx.db.get("restaurants", c.restaurantId);
  const charge = await ctx.db.get("gatewayCharges", c.chargeId);
  return {
    _id: c._id, _creationTime: c._creationTime, status: c.status, reason: c.reason, reasonLabel: CLAIM_REASON_LABEL[c.reason], details: c.details, amount: c.amount,
    photos: await photoUrls(ctx, c.photos), answerBy: c.answerBy, confirmBy: c.confirmBy ?? null,
    answer: c.answer ? { kind: c.answer.kind, note: c.answer.note, amount: c.answer.amount ?? null, at: c.answer.at, photos: await photoUrls(ctx, c.answer.photos) } : null,
    escalatedAt: c.escalatedAt ?? null, escalationNote: c.escalationNote ?? null,
    decision: c.decision ? { outcome: c.decision.outcome, amount: c.decision.amount ?? null, note: c.decision.note, at: c.decision.at } : null,
    refunded: c.refunded ?? null, closedHow: c.closedHow ?? null,
    order: order ? { _id: order._id, code: order.code, date: order.date, time: order.time, itemsTotal: order.quote.itemsTotal, items: order.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })) } : null,
    restaurant: { _id: c.restaurantId, name: restaurant?.name ?? "Restaurant", phone: restaurant?.phone ?? null },
    paidWith: charge ? METHOD_LABEL[charge.method] : null,
  };
}


// ───────────────────────── customer ─────────────────────────

/**
 * Until when the customer may take the claim to Kadao: after a decline, from the decline; while
 * unanswered, from the restaurant's answer time; "refunded in person" until it closes on its own.
 * Null when the claim cannot be escalated (any more, or yet).
 */
export function escalateUntil(c: Pick<Doc<"restaurantClaims">, "status" | "answerBy" | "answer" | "confirmBy">, escalateHours: number): number | null {
  if (c.status === "declined") return (c.answer?.at ?? c.answerBy) + escalateHours * HOUR_MS;
  if (c.status === "open") return c.answerBy + escalateHours * HOUR_MS;
  if (c.status === "in_person") return c.confirmBy ?? null;
  return null;
}

async function ownOrder(ctx: QueryCtx, orderId: Id<"restaurantOrders">) {
  const me = await requirePermission(ctx, "booking:create");
  const o = await ctx.db.get("restaurantOrders", orderId);
  if (!o || o.touristId !== me._id) throw new ConvexError({ code: "order_not_found" });
  return { me, o };
}

async function ownClaim(ctx: QueryCtx, claimId: Id<"restaurantClaims">) {
  const me = await requirePermission(ctx, "booking:create");
  const c = await ctx.db.get("restaurantClaims", claimId);
  if (!c || c.touristId !== me._id) throw new ConvexError({ code: "claim_not_found" });
  return { me, c };
}

/** The claim on one of the customer's orders, and whether one can still be filed. */
export const forOrder = query({
  args: { orderId: v.id("restaurantOrders") },
  handler: async (ctx, { orderId }) => {
    const { o } = await ownOrder(ctx, orderId);
    const claim = await ctx.db.query("restaurantClaims").withIndex("by_orderId", (q) => q.eq("orderId", o._id)).first();
    const { restaurants } = await configToday(ctx, o.tenantId);
    const servedAt = o.status === "served" ? o.phaseAt?.served ?? null : null;
    return {
      claim: claim ? { ...(await present(ctx, claim)), escalateUntil: escalateUntil(claim, restaurants.claimEscalateHours) } : null,
      /** Until when a claim can be filed (null: not served, so no claim). */
      fileUntil: !claim && servedAt !== null ? servedAt + restaurants.claimWindowHours * HOUR_MS : null,
      itemsTotal: o.quote.itemsTotal,
    };
  },
});

/** File a claim on a served order: one per order, within the claim window. */
export const file = mutation({
  args: { orderId: v.id("restaurantOrders"), reason, details: v.string(), amount: v.number(), photos: v.array(v.id("_storage")) },
  returns: v.id("restaurantClaims"),
  handler: async (ctx, args) => {
    const { me, o } = await ownOrder(ctx, args.orderId);
    if (o.status !== "served" || !o.chargeId) throw new ConvexError({ code: "claim_unavailable" });
    if (await ctx.db.query("restaurantClaims").withIndex("by_orderId", (q) => q.eq("orderId", o._id)).first()) throw new ConvexError({ code: "claim_already_filed" });
    const { restaurants } = await configToday(ctx, o.tenantId);
    const servedAt = o.phaseAt?.served ?? o._creationTime;
    if (Date.now() > servedAt + restaurants.claimWindowHours * HOUR_MS) throw new ConvexError({ code: "claim_window_closed" });
    const problems = claimProblems({ amount: args.amount, itemsTotal: o.quote.itemsTotal, details: args.details, photos: args.photos.length });
    if (problems.length) throw new ConvexError({ code: "invalid_claim", field: problems[0], max: o.quote.itemsTotal });
    const photos = await checkPhotos(ctx, me._id, args.photos);
    const answerBy = Date.now() + restaurants.claimAnswerHours * HOUR_MS;
    const id = await ctx.db.insert("restaurantClaims", {
      tenantId: o.tenantId, orderId: o._id, restaurantId: o.restaurantId, touristId: me._id, chargeId: o.chargeId,
      reason: args.reason, details: args.details.trim(), amount: args.amount, photos, status: "open", answerBy,
    });
    const r = await ctx.db.get("restaurants", o.restaurantId);
    await notify(ctx, o.tenantId, r?.ownerId, "Refund claim on an order", `Order ${o.code}: ${CLAIM_REASON_LABEL[args.reason]}, ${peso(args.amount)}. Answer in your restaurant console.`);
    await audit(ctx, { tenantId: o.tenantId, actorId: me._id, action: "claim.filed", entity: "restaurantClaims", entityId: id, detail: `${o.code}: ${peso(args.amount)}` });
    return id;
  },
});

/** The customer confirms the restaurant refunded them in person: the claim closes. */
export const confirmInPerson = mutation({
  args: { claimId: v.id("restaurantClaims") },
  returns: v.null(),
  handler: async (ctx, { claimId }) => {
    const { me, c } = await ownClaim(ctx, claimId);
    if (c.status !== "in_person") throw new ConvexError({ code: "claim_not_open" });
    await ctx.db.patch("restaurantClaims", c._id, { status: "closed", closedHow: "customer_confirmed" });
    await audit(ctx, { tenantId: c.tenantId, actorId: me._id, action: "claim.confirmed_in_person", entity: "restaurantClaims", entityId: c._id });
    const r = await ctx.db.get("restaurants", c.restaurantId);
    await notify(ctx, c.tenantId, r?.ownerId, "Claim closed", "The customer confirmed you refunded them in person.");
    return null;
  },
});

/**
 * Take the claim to Kadao (TC-P2-14-04): after a decline, after "refunded in person" (the customer
 * disputes it), or when the restaurant has not answered in time.
 */
export const escalate = mutation({
  args: { claimId: v.id("restaurantClaims"), note: v.string() },
  returns: v.null(),
  handler: async (ctx, { claimId, note }) => {
    const { me, c } = await ownClaim(ctx, claimId);
    const unanswered = c.status === "open" && Date.now() >= c.answerBy;
    if (!(c.status === "declined" || c.status === "in_person" || unanswered)) throw new ConvexError({ code: "claim_cannot_escalate", answerBy: c.answerBy });
    // Not forever: a claim declined weeks ago cannot be reopened (the setting is the restaurants' claimEscalateHours).
    const until = escalateUntil(c, (await configToday(ctx, c.tenantId)).restaurants.claimEscalateHours);
    if (until !== null && Date.now() > until) throw new ConvexError({ code: "claim_escalation_closed", until });
    const text = note.trim();
    if (text.length < 5 || text.length > 1000) throw new ConvexError({ code: "invalid_reason" });
    await ctx.db.patch("restaurantClaims", c._id, { status: "escalated", escalatedAt: Date.now(), escalationNote: text });
    await audit(ctx, { tenantId: c.tenantId, actorId: me._id, action: "claim.escalated", entity: "restaurantClaims", entityId: c._id, detail: text });
    const r = await ctx.db.get("restaurants", c.restaurantId);
    const order = await ctx.db.get("restaurantOrders", c.orderId);
    await notify(ctx, c.tenantId, r?.ownerId, "Claim taken to Kadao", `The customer asked Kadao to decide the claim on order ${order?.code ?? ""}. Kadao may contact you.`);
    await notifyAdmins(ctx, c.tenantId, "Restaurant claim to decide", `Order ${order?.code ?? ""} at ${r?.name ?? "a restaurant"}: ${peso(c.amount)}. See Disputes.`);
    return null;
  },
});

// ───────────────────────── restaurant ─────────────────────────

async function ownerClaim(ctx: QueryCtx, claimId: Id<"restaurantClaims">) {
  const me = await requirePermission(ctx, "restaurant:manage_listing");
  const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
  const c = await ctx.db.get("restaurantClaims", claimId);
  if (!r || !c || c.restaurantId !== r._id) throw new ConvexError({ code: "claim_not_found" });
  return { me, r, c };
}

/** The restaurant's claims: open and escalated first, then the last decided ones. */
export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return [];
    const rows = [];
    // Claims still moving. Decided ones (refunded, closed) are in decidedPage.
    for (const status of ["open", "escalated", "in_person", "declined"] as const) {
      const docs = await ctx.db.query("restaurantClaims").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", status)).order("desc").take(50);
      for (const c of docs) {
        const guest = await ctx.db.get("profiles", c.touristId);
        rows.push({ ...(await present(ctx, c)), customerFirstName: guest?.name.split(" ")[0] ?? "Customer" });
      }
    }
    return rows;
  },
});

/** The restaurant's decided claims (refunded or closed), newest first. */
export const decidedPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db.query("restaurantClaims").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id))
      .filter((q) => q.or(q.eq(q.field("status"), "refunded"), q.eq(q.field("status"), "closed")))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25), maximumRowsRead: 500 });
    const page = [];
    for (const c of result.page) {
      const guest = await ctx.db.get("profiles", c.touristId);
      page.push({ ...(await present(ctx, c)), customerFirstName: guest?.name.split(" ")[0] ?? "Customer" });
    }
    return { ...result, page };
  },
});

/** Refund (gateway, from the restaurant's next payout), refunded in person, or decline with a reason. */
export const answer = mutation({
  args: {
    claimId: v.id("restaurantClaims"),
    kind: v.union(v.literal("refund"), v.literal("in_person"), v.literal("decline")),
    note: v.string(),
    photos: v.array(v.id("_storage")),
    /** Refund: part of the claim (defaults to the whole claim). */
    amount: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, r, c } = await ownerClaim(ctx, args.claimId);
    if (c.status !== "open") throw new ConvexError({ code: "claim_not_open" });
    const note = args.note.trim();
    if (note.length > 1000 || (args.kind === "decline" && note.length < 3)) throw new ConvexError({ code: "invalid_reason" });
    const photos = await checkPhotos(ctx, me._id, args.photos);
    const order = await ctx.db.get("restaurantOrders", c.orderId);
    const now = Date.now();
    if (args.kind === "refund") {
      const amount = args.amount ?? c.amount;
      if (!Number.isInteger(amount) || amount < 1 || amount > c.amount) throw new ConvexError({ code: "invalid_refund_amount", max: c.amount });
      const refund = await refundAfterRelease(ctx, c.chargeId, amount, { claimId: c._id, reason: `Claim refund on order ${order?.code ?? ""}` });
      await ctx.db.patch("restaurantClaims", c._id, { status: "refunded", answer: { kind: "refund", note, photos, amount, at: now }, refunded: { amount, by: "restaurant" } });
      await audit(ctx, { tenantId: c.tenantId, actorId: me._id, action: "claim.refunded", entity: "restaurantClaims", entityId: c._id, detail: `${peso(amount)} to ${refund.method}, deducted from the next payout` });
      await notify(ctx, c.tenantId, c.touristId, "Refund approved", `${r.name} refunded ${peso(amount)} for order ${order?.code ?? ""}. It goes back to your ${METHOD_LABEL[refund.method]}.`);
      return null;
    }
    if (args.kind === "in_person") {
      const { restaurants } = await configToday(ctx, c.tenantId);
      const confirmBy = now + restaurants.inPersonConfirmHours * HOUR_MS;
      await ctx.db.patch("restaurantClaims", c._id, { status: "in_person", answer: { kind: "in_person", note, photos, at: now }, confirmBy });
      await ctx.scheduler.runAt(confirmBy, internal.restaurantClaims.closeInPerson, { claimId: c._id });
      await audit(ctx, { tenantId: c.tenantId, actorId: me._id, action: "claim.refunded_in_person", entity: "restaurantClaims", entityId: c._id, detail: note });
      await notify(ctx, c.tenantId, c.touristId, "Refunded in person?", `${r.name} says it refunded you in person for order ${order?.code ?? ""}. Confirm it in Kadao, or tell Kadao if it did not.`);
      return null;
    }
    await ctx.db.patch("restaurantClaims", c._id, { status: "declined", answer: { kind: "decline", note, photos, at: now } });
    await audit(ctx, { tenantId: c.tenantId, actorId: me._id, action: "claim.declined", entity: "restaurantClaims", entityId: c._id, detail: note });
    await notify(ctx, c.tenantId, c.touristId, "Claim declined", `${r.name} declined your claim on order ${order?.code ?? ""}: ${note} You can ask Kadao to decide.`);
    return null;
  },
});

/** "Refunded in person" closes on its own when the customer neither confirms nor disputes in time (TC-P2-14-03). */
export const closeInPerson = internalMutation({
  args: { claimId: v.id("restaurantClaims") },
  returns: v.null(),
  handler: async (ctx, { claimId }) => {
    const c = await ctx.db.get("restaurantClaims", claimId);
    if (!c || c.status !== "in_person" || (c.confirmBy ?? 0) > Date.now()) return null;
    await ctx.db.patch("restaurantClaims", c._id, { status: "closed", closedHow: "time_passed" });
    await audit(ctx, { tenantId: c.tenantId, actorId: null, action: "claim.closed_in_person", entity: "restaurantClaims", entityId: c._id });
    return null;
  },
});

// ───────────────────────── admin (Disputes) ─────────────────────────

/** Escalated claims first (oldest first), then the last decided ones, with both sides' photos. */
export const disputes = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const open = await ctx.db.query("restaurantClaims").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "escalated")).order("asc").take(50);
    return { open: await Promise.all(open.map((c) => withCustomer(ctx, c))) };
  },
});

async function withCustomer(ctx: QueryCtx, c: Doc<"restaurantClaims">) {
  const guest = await ctx.db.get("profiles", c.touristId);
  return { ...(await present(ctx, c)), customer: { name: guest?.name ?? "Deleted account", phone: guest?.phone ?? null } };
}

/** Claims the admin decided, newest first. */
export const decidedDisputesPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const result = await ctx.db.query("restaurantClaims").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId))
      .filter((q) => q.neq(q.field("decision"), undefined))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25), maximumRowsRead: 500 });
    return { ...result, page: await Promise.all(result.page.map((c) => withCustomer(ctx, c))) };
  },
});

/**
 * The admin's final decision on an escalated claim. A refund goes back to the customer's method
 * through the gateway (Kadao refunds first) and is deducted from the restaurant's next payout.
 */
export const decide = mutation({
  args: { claimId: v.id("restaurantClaims"), outcome: v.union(v.literal("refund"), v.literal("close")), amount: v.optional(v.number()), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const c = await ctx.db.get("restaurantClaims", args.claimId);
    if (!c || c.tenantId !== me.tenantId) throw new ConvexError({ code: "claim_not_found" });
    if (c.status !== "escalated") throw new ConvexError({ code: "claim_not_open" });
    const note = args.note.trim();
    if (note.length < 3 || note.length > 1000) throw new ConvexError({ code: "invalid_reason" });
    const order = await ctx.db.get("restaurantOrders", c.orderId);
    const r = await ctx.db.get("restaurants", c.restaurantId);
    // Nobody decides a claim on their own order or their own restaurant.
    if (c.touristId === me._id || r?.ownerId === me._id) throw new ConvexError({ code: "own_payment" });
    const now = Date.now();
    if (args.outcome === "refund") {
      const amount = args.amount ?? c.amount;
      if (!Number.isInteger(amount) || amount < 1 || amount > c.amount) throw new ConvexError({ code: "invalid_refund_amount", max: c.amount });
      const refund = await refundAfterRelease(ctx, c.chargeId, amount, { claimId: c._id, reason: `Claim refund decided by Kadao on order ${order?.code ?? ""}` });
      await ctx.db.patch("restaurantClaims", c._id, { status: "refunded", decision: { by: me._id, at: now, outcome: "refund", amount, note }, refunded: { amount, by: "kadao" } });
      await audit(ctx, { tenantId: c.tenantId, actorId: me._id, action: "claim.decided_refund", entity: "restaurantClaims", entityId: c._id, detail: `${peso(amount)} to ${refund.method}, deducted from the restaurant's next payout. ${note}` });
      await notify(ctx, c.tenantId, c.touristId, "Kadao decided your claim", `${peso(amount)} goes back to your ${METHOD_LABEL[refund.method]} for order ${order?.code ?? ""}. ${note}`);
      await notify(ctx, c.tenantId, r?.ownerId, "Kadao decided a claim", `Kadao refunded ${peso(amount)} for order ${order?.code ?? ""}; it is deducted from your next payout. ${note}`);
      return null;
    }
    await ctx.db.patch("restaurantClaims", c._id, { status: "closed", closedHow: "admin", decision: { by: me._id, at: now, outcome: "close", note } });
    await audit(ctx, { tenantId: c.tenantId, actorId: me._id, action: "claim.decided_close", entity: "restaurantClaims", entityId: c._id, detail: note });
    await notify(ctx, c.tenantId, c.touristId, "Kadao decided your claim", `No refund for order ${order?.code ?? ""}: ${note}`);
    await notify(ctx, c.tenantId, r?.ownerId, "Kadao decided a claim", `The claim on order ${order?.code ?? ""} is closed without a refund. ${note}`);
    return null;
  },
});

// ───────────────────────── photo retention ─────────────────────────

/** Claim photos are kept this long after the claim ended (decided 2026-12-06). */
export const CLAIM_PHOTO_RETENTION_MS = 365 * 24 * HOUR_MS;

/**
 * When the claim ended, or null while it can still change: refunded or closed claims end at their last
 * answer or decision; a declined claim ends when it can no longer be taken to Kadao. Open, "refunded in
 * person" (until confirmed or timed out) and escalated claims never end here.
 */
export function claimEndedAt(c: Doc<"restaurantClaims">, escalateHours: number): number | null {
  if (c.status === "refunded" || c.status === "closed") return Math.max(c.decision?.at ?? 0, c.answer?.at ?? 0, c.confirmBy ?? 0, c._creationTime);
  if (c.status === "declined") return escalateUntil(c, escalateHours);
  return null;
}

/** Daily: delete the photos of claims that ended more than a year ago. The claim and money records stay. */
export const purgeOldClaimPhotos = internalMutation({
  args: {},
  returns: v.object({ purged: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    let purged = 0;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      // A town that has not published its settings has no claims yet.
      if (!(await operationsVersionInForce(ctx, tenant._id, localDate(now)))) continue;
      const { restaurants } = await configToday(ctx, tenant._id);
      for (const status of ["refunded", "closed", "declined"] as const) {
        const claims = await ctx.db.query("restaurantClaims").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", status))
          .filter((q) => q.eq(q.field("photosPurgedAt"), undefined)).take(500);
        for (const c of claims) {
          if (c.photosPurgedAt !== undefined || purged >= 100) continue;
          const ended = claimEndedAt(c, restaurants.claimEscalateHours);
          if (ended === null || now < ended + CLAIM_PHOTO_RETENTION_MS) continue;
          for (const id of [...c.photos, ...(c.answer?.photos ?? [])]) await ctx.storage.delete(id);
          await ctx.db.patch("restaurantClaims", c._id, { photos: [], ...(c.answer ? { answer: { ...c.answer, photos: [] } } : {}), photosPurgedAt: now });
          purged++;
        }
      }
    }
    if (purged >= 100) await ctx.scheduler.runAfter(0, internal.restaurantClaims.purgeOldClaimPhotos, {});
    return { purged };
  },
});
