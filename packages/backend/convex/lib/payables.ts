import { dayRange, dayText, splitCheckout } from "@kadao/core";
import { ConvexError, type Infer } from "convex/values";

import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { payRideFee, rideAmountDue } from "../bookings";
import { guidePayable, payGuideFee } from "../guideFees";
import { eventPayable, payEvent } from "../restaurantEvents";
import { orderPayable, payOrder } from "../restaurantOrders";
import type { manualPaymentSubject } from "../schema";
import { unpaidExpiresAt } from "./bookingRules";
import type { ManualCharge } from "./gateway";
import { spendableCredit } from "./ledger";
import { payStay, stayPayable } from "./stays";
import { configToday } from "./tenant";

export { PAYABLE_NAMES, type PayableKind } from "./payableKinds";

/**
 * Everything Kadao takes payment for online, one entry per kind (decided 2026-12-11): QR payments, payouts and sales
 * read this table instead of each listing the kinds. A new kind of payment is one entry here (and its names in
 * payableKinds.ts); the type checker then asks for it everywhere it is needed.
 */
export type Subject = Infer<typeof manualPaymentSubject>;
type IdOf<K extends Subject["kind"]> = Extract<Subject, { kind: K }>["id"];
/** A payment an admin confirmed: the QR transfer's amount and reference. */
export type ConfirmedPay = { method: "gcash" | "maya"; manual: ManualCharge };

interface Payable<K extends Subject["kind"]> {
  /** The customer's own booking, checked payable now: what to send, and its name. Throws when it cannot be paid. */
  due(ctx: QueryCtx, me: Doc<"profiles">, id: IdOf<K>): Promise<{ due: number; label: string }>;
  /** Its name for staff, statements and refunds (no ownership check). */
  label(ctx: QueryCtx, id: IdOf<K>): Promise<string>;
  /** Pays it, exactly as the gateway would: an admin confirmed the customer's QR payment. */
  pay(ctx: MutationCtx, customer: Doc<"profiles">, id: IdOf<K>, pay: ConfirmedPay): Promise<void>;
  /** A QR payment was refused or sent back: free the booking now if its time to pay ran out meanwhile. */
  afterRefused(ctx: MutationCtx, id: IdOf<K>): Promise<void>;
}

const notFound = () => new ConvexError({ code: "booking_not_found" });
const notPayable = () => new ConvexError({ code: "manual_payment_not_payable" });
const charged = async (ctx: QueryCtx, me: Doc<"profiles">, businessShare: number, kadaoFee: number) =>
  splitCheckout({ businessShare, kadaoFee, credit: await spendableCredit(ctx, me._id) }).charged;
const MIN = 60_000;
const nothing = async () => {};

const PAYABLES: { [K in Subject["kind"]]: Payable<K> } = {
  booking: {
    async due(ctx, me, id) {
      const b = await ctx.db.get("bookings", id);
      if (!b || b.touristId !== me._id) throw notFound();
      if (b.status !== "pending_payment") throw new ConvexError({ code: "already_paid" });
      const { queue } = await configToday(ctx, b.tenantId);
      if (Date.now() >= unpaidExpiresAt(b, queue.payWithinMinutes)) throw new ConvexError({ code: "booking_expired" });
      return { due: (await rideAmountDue(ctx, me, b)).due, label: `${b.kind === "tour" ? "Tour" : "Ride"} ${b.tripCode}` };
    },
    async label(ctx, id) {
      const b = await ctx.db.get("bookings", id);
      return b ? `${b.kind === "tour" ? "Tour" : "Ride"} ${b.tripCode}` : "Ride";
    },
    async pay(ctx, customer, id, pay) {
      const b = await ctx.db.get("bookings", id);
      if (!b || b.status !== "pending_payment") throw notPayable();
      await payRideFee(ctx, customer, b, pay);
    },
    afterRefused: nothing,
  },
  stay: {
    async due(ctx, me, id) {
      const b = await ctx.db.get("resortBookings", id);
      if (!b || b.touristId !== me._id) throw notFound();
      const { resort, businessShare, kadaoFee } = await stayPayable(ctx, b);
      return { due: await charged(ctx, me, businessShare, kadaoFee), label: `Stay deposit, ${resort.name}` };
    },
    async label(ctx, id) {
      const b = await ctx.db.get("resortBookings", id);
      const resort = b ? await ctx.db.get("resorts", b.resortId) : null;
      return b ? `Stay deposit, ${resort?.name ?? "place"} (${dayRange(b.checkIn, b.checkOut)})` : "Stay deposit";
    },
    async pay(ctx, customer, id, pay) {
      const b = await ctx.db.get("resortBookings", id);
      if (!b) throw notPayable();
      await payStay(ctx, customer, b, pay);
    },
    async afterRefused(ctx, id) {
      await ctx.scheduler.runAfter(0, internal.resorts.expireUnpaidStay, { resortBookingId: id });
    },
  },
  restaurantOrder: {
    async due(ctx, me, id) {
      const o = await ctx.db.get("restaurantOrders", id);
      if (!o || o.touristId !== me._id) throw notFound();
      const { r, rules, businessShare, kadaoFee } = await orderPayable(ctx, o);
      if (Date.parse(`${o.date}T${o.time}:00+08:00`) < Date.now() + rules.payCutoffMinutes * MIN) throw new ConvexError({ code: "order_too_late" });
      return { due: await charged(ctx, me, businessShare, kadaoFee), label: `Order ${o.code}, ${r.name}` };
    },
    async label(ctx, id) {
      const o = await ctx.db.get("restaurantOrders", id);
      const r = o ? await ctx.db.get("restaurants", o.restaurantId) : null;
      return o ? `Order ${o.code}, ${r?.name ?? "restaurant"} · ${dayText(o.date)}${o.status === "no_show" ? " · no-show" : ""}` : "Restaurant order";
    },
    async pay(ctx, customer, id, pay) {
      const o = await ctx.db.get("restaurantOrders", id);
      if (!o || o.status !== "pending_payment") throw notPayable();
      await payOrder(ctx, customer, o, pay);
    },
    afterRefused: nothing,
  },
  event: {
    async due(ctx, me, id) {
      const e = await ctx.db.get("restaurantEvents", id);
      if (!e || e.touristId !== me._id) throw notFound();
      const { r, businessShare, kadaoFee } = await eventPayable(ctx, e);
      return { due: await charged(ctx, me, businessShare, kadaoFee), label: `Event deposit, ${r.name}` };
    },
    async label(ctx, id) {
      const e = await ctx.db.get("restaurantEvents", id);
      const r = e ? await ctx.db.get("restaurants", e.restaurantId) : null;
      return e ? `Event deposit, ${r?.name ?? "restaurant"} · ${e.occasion} · ${dayText(e.date)}` : "Event deposit";
    },
    async pay(ctx, customer, id, pay) {
      const e = await ctx.db.get("restaurantEvents", id);
      if (!e) throw notPayable();
      await payEvent(ctx, customer, e, pay);
    },
    afterRefused: nothing,
  },
  guide: {
    async due(ctx, me, id) {
      const b = await ctx.db.get("guideBookings", id);
      if (!b || b.touristId !== me._id) throw notFound();
      const { kadaoFee } = await guidePayable(ctx, b);
      return { due: await charged(ctx, me, 0, kadaoFee), label: `Guide fee, ${dayText(b.date)}` };
    },
    async label(ctx, id) {
      const b = await ctx.db.get("guideBookings", id);
      return b ? `Guided tour · ${dayText(b.date)}` : "Guided tour";
    },
    async pay(ctx, customer, id, pay) {
      const b = await ctx.db.get("guideBookings", id);
      if (!b) throw notPayable();
      await payGuideFee(ctx, customer, b, pay);
    },
    async afterRefused(ctx, id) {
      await ctx.scheduler.runAfter(0, internal.guideFees.expireUnpaid, { guideBookingId: id });
    },
  },
};

/** The entry for a subject: the only place a subject's id is matched to its kind's entry. */
const entry = (subject: Subject) => PAYABLES[subject.kind] as unknown as Payable<Subject["kind"]>;

export const payableDue = (ctx: QueryCtx, me: Doc<"profiles">, subject: Subject) => entry(subject).due(ctx, me, subject.id as never);
export const payableLabel = (ctx: QueryCtx, subject: Subject) => entry(subject).label(ctx, subject.id as never);
export const payPayable = (ctx: MutationCtx, customer: Doc<"profiles">, subject: Subject, pay: ConfirmedPay) => entry(subject).pay(ctx, customer, subject.id as never, pay);
export const afterPayableRefused = (ctx: MutationCtx, subject: Subject) => entry(subject).afterRefused(ctx, subject.id as never);
