import { clockLabel, dayText } from "@kadao/core";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { refundInFull, refundSentence, releaseToBusiness } from "./gateway";
import { notifyBooking } from "./notifications";
import { partnerLetDown } from "./reliability";

/**
 * Every way a pre-order ends (ADR 0010). One call moves the money, sets the status, switches the rider's link off,
 * tells the people concerned and records a strike when the restaurant let the customer down. Whether the order may
 * end this way now is checked by the caller.
 */
export type OrderEnding =
  /** Not paid yet: no money to move, and the restaurant never saw it. */
  | { how: "never_paid"; by: "customer" | "kadao" }
  | { how: "cancelled_by_customer" }
  | { how: "declined"; reason: string }
  | { how: "not_answered" }
  /** Kadao confirmed the QR payment when there was no time left to answer: the restaurant never saw the order. */
  | { how: "confirmed_too_late" }
  | { how: "cancelled_by_restaurant"; reason: string; actorId: Id<"profiles"> }
  /** Accepted, but neither served nor marked no-show before the deadline. */
  | { how: "not_finished" }
  | { how: "served" }
  | { how: "no_show" };

type Order = Doc<"restaurantOrders">;
type Refund = Awaited<ReturnType<typeof refundInFull>>;

/** Returns what went back to the customer, or null when nothing did. */
export async function endOrder(ctx: MutationCtx, o: Order, ending: OrderEnding): Promise<Refund | null> {
  if (ending.how === "never_paid") {
    await ctx.db.patch("restaurantOrders", o._id, { status: "cancelled", cancelledBy: ending.by });
    return null;
  }
  // The restaurant earns the meal when it was collected, or cooked for someone who never came.
  const earned = ending.how === "served" || ending.how === "no_show";
  let refund: Refund | null = null;
  if (earned) await releaseToBusiness(ctx, o.chargeId!);
  else refund = await refundInFull(ctx, o.chargeId!);
  // The rider's link stops working and the last position is dropped.
  await ctx.db.patch("restaurantOrders", o._id, { ...outcome(o, ending), riderToken: undefined, riderLocation: undefined });
  const point = await ctx.db.query("liveRiderLocations").withIndex("by_orderId", (q) => q.eq("orderId", o._id)).unique();
  if (point) await ctx.db.delete("liveRiderLocations", point._id);
  await tell(ctx, o, ending, refund);
  return refund;
}

type PaidEnding = Exclude<OrderEnding, { how: "never_paid" }>;

function outcome(o: Order, ending: PaidEnding): Partial<Order> {
  switch (ending.how) {
    case "cancelled_by_customer": return { status: "cancelled", cancelledBy: "customer" };
    case "declined": return { status: "declined", declineReason: ending.reason };
    case "not_answered":
    case "confirmed_too_late": return { status: "expired" };
    case "cancelled_by_restaurant": return { status: "cancelled", cancelledBy: "restaurant", declineReason: ending.reason };
    case "not_finished": return { status: "cancelled", cancelledBy: "kadao", declineReason: "Fulfillment was not confirmed before the deadline. You were refunded in full." };
    case "served": return { status: "served", phaseAt: { ...o.phaseAt, served: Date.now() } };
    case "no_show": return { status: "no_show" };
  }
}

async function tell(ctx: MutationCtx, o: Order, ending: PaidEnding, refund: Refund | null) {
  const r = await ctx.db.get("restaurants", o.restaurantId);
  const name = r?.name ?? "The restaurant";
  const back = refund ? refundSentence(refund) : "";
  const customer = (title: string, body: string) => notifyBooking(ctx, o.tenantId, o.touristId, title, body);
  /** Tells the customer and records the strike together; a restaurant that is gone gets no strike. */
  const letDown = async (type: "no_answer" | "not_fulfilled" | "cancelled", title: string, body: string, more: { actorId?: Id<"profiles">; reason?: string; ownerNotice?: { title: string; body: string } } = {}) => {
    if (!r) return await customer(title, body);
    await partnerLetDown(ctx, {
      tenantId: o.tenantId, partner: { kind: "restaurant", id: r._id }, name: r.name, type, table: "restaurantOrders", booking: o._id,
      log: { actorId: more.actorId ?? null, detail: more.reason },
      notices: [{ to: o.touristId, title, body }, ...(more.ownerNotice ? [{ to: r.ownerId, ...more.ownerNotice }] : [])],
    });
  };
  switch (ending.how) {
    case "cancelled_by_customer":
      return await notifyBooking(ctx, o.tenantId, r?.ownerId ?? null, "Pre-order cancelled", `Order ${o.code} (${dayText(o.date)} ${clockLabel(o.time)}) was cancelled by the customer before cooking.`);
    case "declined":
      return await customer("Pre-order declined", `${name} declined order ${o.code}: ${ending.reason} ${back}`);
    case "not_answered":
      return await letDown("no_answer", "Pre-order not answered", `The restaurant did not answer order ${o.code} in time. Your payment is refunded in full.`);
    case "confirmed_too_late":
      return await customer("Pre-order refunded", `Kadao confirmed your payment for order ${o.code} too late for ${name} to prepare it. ${back} We are sorry.`);
    case "cancelled_by_restaurant":
      return await letDown("cancelled", "The restaurant cancelled your order", `${name} cancelled order ${o.code}: ${ending.reason} ${back}`, { actorId: ending.actorId, reason: ending.reason });
    case "not_finished":
      return await letDown("not_fulfilled", "Pre-order refunded", `Fulfillment of ${o.code} was not confirmed, so your payment was refunded in full.`, {
        ownerNotice: { title: "Pre-order expired", body: `${o.code} was refunded because fulfillment was not confirmed before the deadline.` },
      });
    case "served": {
      const done = { dine_in: "Enjoy your meal", pickup: "Picked up", delivery: "Delivered" }[o.fulfillment ?? "dine_in"];
      return await customer(`${done}: ${o.code}`, `Thank you for ordering from ${name} on Kadao.`);
    }
    case "no_show":
      return await customer(`Order ${o.code} marked no-show`, `${name} marked order ${o.code} as not collected. The meal stays paid; ask the restaurant if this is a mistake.`);
  }
}
