import { dayText } from "@kadao/core";
import { v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { cashFor } from "./dispatch";
import { requireProfile } from "./lib/auth";

const methods = { gcash: "GCash", maya: "Maya", card: "Card", credit: "Kadao credits", resort: "Resort settlement", bank: "Bank transfer" };
type Line = { label: string; value: string | number };
type Receipt = {
  title: string;
  amountLabel: string;
  amount: number;
  reference: string;
  referenceLabel?: string;
  recordedAt: number | null;
  lines: Line[];
  note?: string;
};

function paymentLines(method: keyof typeof methods, charged: number, credit: number): Line[] {
  return [
    ...(charged > 0 ? [{ label: methods[method], value: charged }] : []),
    ...(credit > 0 ? [{ label: methods.credit, value: credit }] : []),
  ];
}

export const get = query({
  args: {
    kind: v.union(v.literal("booking"), v.literal("stay"), v.literal("order"), v.literal("event"), v.literal("cashout")),
    transactionId: v.string(),
  },
  handler: async (ctx, { kind, transactionId }): Promise<Receipt | null> => {
    const me = await requireProfile(ctx);
    if (kind === "cashout") {
      const id = ctx.db.normalizeId("refundRequests", transactionId);
      const request = id ? await ctx.db.get("refundRequests", id) : null;
      if (!request || request.profileId !== me._id || request.status !== "sent" || !request.paymentRef) return null;
      return {
        title: "Cash-out receipt", amountLabel: "Amount transferred", amount: request.amount,
        reference: request.paymentRef, referenceLabel: "Transfer reference number", recordedAt: request.decidedAt ?? null,
        lines: [{ label: "Transfer method", value: methods[request.payout.method] }],
      };
    }

    if (kind === "booking") return await bookingReceipt(ctx, transactionId, me._id);

    const subject = await gatewaySubject(ctx, kind, transactionId, me._id);
    if (!subject) return null;
    const charge = await ctx.db.get("gatewayCharges", subject.chargeId);
    if (!charge || charge.profileId !== me._id || charge.subject.id !== transactionId || charge.charged + charge.creditApplied <= 0) return null;
    return {
      title: subject.title,
      amountLabel: charge.status === "refunded" || charge.refunded > 0 ? "Original payment recorded" : "Payment recorded",
      amount: charge.charged + charge.creditApplied,
      reference: charge.reference,
      recordedAt: charge._creationTime,
      lines: [
        ...subject.lines,
        ...(kind !== "order" ? [
          { label: "Deposit", value: charge.businessShare },
          { label: "Booking fee", value: charge.kadaoFee },
        ] : []),
        ...paymentLines(charge.method, charge.charged, charge.creditApplied),
        ...(charge.refunded > 0 ? [{ label: "Refunded to payment method", value: charge.refunded }] : []),
        ...(charge.status === "refunded" && charge.creditApplied > 0 ? [{ label: "Returned to Kadao credits", value: charge.creditApplied }] : []),
      ],
      note: subject.note,
    };
  },
});

async function bookingReceipt(ctx: QueryCtx, transactionId: string, profileId: Id<"profiles">): Promise<Receipt | null> {
  const id = ctx.db.normalizeId("bookings", transactionId);
  const booking = id ? await ctx.db.get("bookings", id) : null;
  if (!booking || booking.touristId !== profileId) return null;
  const payment = await ctx.db.query("payments")
    .withIndex("by_bookingId_and_status", (q) => q.eq("bookingId", booking._id).eq("status", "paid")).first();
  const ended = booking.status === "completed" ? await ctx.db.query("tripEvents")
    .withIndex("by_bookingId_and_type", (q) => q.eq("bookingId", booking._id).eq("type", "trip_ended")).first() : null;
  const cash = ended ? cashFor(booking) : 0;
  const amount = payment ? payment.amount + payment.creditApplied : 0;
  if (amount <= 0 && cash <= 0) return null;
  const destinationSlug = booking.destinationSlug;
  const destination = booking.dropoffName ?? (destinationSlug
    ? (await ctx.db.query("destinations")
        .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", booking.tenantId).eq("slug", destinationSlug)).unique())?.name
    : undefined) ?? (booking.tourId ? (await ctx.db.get("tours", booking.tourId))?.name : undefined);
  return {
    title: booking.kind === "tour" ? "Tour receipt" : "Ride receipt",
    amountLabel: amount > 0 ? "Booking payment recorded" : "Cash fare confirmed",
    amount: amount > 0 ? amount : cash,
    reference: amount > 0 && payment ? payment.reference : booking.tripCode,
    referenceLabel: amount > 0 ? undefined : "Trip reference",
    recordedAt: amount > 0 && payment ? payment._creationTime : ended?.occurredAt ?? null,
    lines: [
      ...(destination ? [{ label: "Destination", value: destination }] : []),
      { label: "Trip code", value: booking.tripCode },
      ...(payment ? paymentLines(payment.method, payment.amount, payment.creditApplied) : []),
      ...(amount > 0 && cash > 0 ? [{ label: "Cash fare confirmed separately", value: cash }] : []),
    ],
    note: booking.status === "cancelled"
      ? "This is the original payment for a cancelled booking. Any refund goes back to the original payment method."
      : cash > 0 ? "The driver or dispatcher confirmed receipt of the cash fare." : "Any cash fare is paid separately to the driver.",
  };
}

async function gatewaySubject(ctx: QueryCtx, kind: "stay" | "order" | "event", id: string, profileId: Id<"profiles">) {
  if (kind === "stay") {
    const key = ctx.db.normalizeId("resortBookings", id);
    const stay = key ? await ctx.db.get("resortBookings", key) : null;
    if (!stay?.chargeId || stay.touristId !== profileId) return null;
    const resort = await ctx.db.get("resorts", stay.resortId);
    return { chargeId: stay.chargeId, title: "Stay deposit receipt", lines: [
      { label: "Property", value: resort?.name ?? "Stay booking" },
      { label: "Stay dates", value: `${dayText(stay.checkIn, true)} to ${dayText(stay.checkOut, true)}` },
    ], note: "This receipt covers the deposit and booking fee recorded in Kadao." };
  }
  if (kind === "order") {
    const key = ctx.db.normalizeId("restaurantOrders", id);
    const order = key ? await ctx.db.get("restaurantOrders", key) : null;
    if (!order?.chargeId || order.touristId !== profileId) return null;
    const restaurant = await ctx.db.get("restaurants", order.restaurantId);
    return { chargeId: order.chargeId, title: "Food order receipt", lines: [
      { label: "Restaurant", value: restaurant?.name ?? "Food order" },
      { label: "Order code", value: order.code },
      ...order.items.map((item) => ({ label: `${item.qty} × ${item.name}`, value: item.price * item.qty })),
      ...(order.quote.deliveryFee ? [{ label: "Delivery fee", value: order.quote.deliveryFee }] : []),
      { label: "Booking fee", value: order.quote.bookingFee },
    ] };
  }
  const key = ctx.db.normalizeId("restaurantEvents", id);
  const event = key ? await ctx.db.get("restaurantEvents", key) : null;
  if (!event?.chargeId || event.touristId !== profileId) return null;
  const restaurant = await ctx.db.get("restaurants", event.restaurantId);
  return { chargeId: event.chargeId, title: "Event deposit receipt", lines: [
    { label: "Venue", value: restaurant?.name ?? "Event booking" },
    { label: "Event date", value: event.date },
  ], note: "This receipt covers the deposit and booking fee recorded in Kadao." };
}
