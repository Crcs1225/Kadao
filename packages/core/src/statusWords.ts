/**
 * What a booking's status is called, in one place (decided 2026-12-25): the bookings list, the web pages and the phone
 * app say the same thing. `phase` puts it in the right group; `tone` says how it feels, and each screen picks the
 * colour. Business pages have their own words where it is their turn ("Waiting for you").
 *
 * Every word here needs a Filipino one in apps/mobile/src/lib/fil.ts (i18n.test.ts checks it).
 */

import { type OrderStatus, unansweredAfter } from "./restaurants";

/** upcoming: still ahead · active: happening now · past: done · closed: cancelled, declined or expired. */
export type BookingPhase = "upcoming" | "active" | "past" | "closed";
export type StatusTone = "primary" | "success" | "warning" | "danger" | "neutral";
export type StatusWords = { label: string; phase: BookingPhase; tone: StatusTone };

const words = (label: string, phase: BookingPhase, tone: StatusTone): StatusWords => ({ label, phase, tone });
/** An unknown status (a newer server than this phone app knows) reads as words, never as a code. */
const unknown = (status: string) => {
  const text = status.replace(/_/g, " ");
  return words(text.charAt(0).toUpperCase() + text.slice(1), "upcoming", "neutral");
};

const DONE = words("Done", "past", "success");
const CANCELLED = words("Cancelled", "closed", "neutral");
const DECLINED = words("Declined", "closed", "neutral");
const NOT_ANSWERED = words("Not answered", "closed", "neutral");
const CONFIRMED = words("Confirmed", "upcoming", "success");
const ON_THE_WAY = words("On the way", "active", "primary");
const DRIVER_ASSIGNED = words("Driver assigned", "active", "primary");
const FINDING_DRIVER = words("Finding a driver", "upcoming", "primary");
const NO_SHOW = words("No-show", "closed", "danger");
const WAITING_FOR_YOU = words("Waiting for you", "upcoming", "warning");

// ───────────────────────── rides ─────────────────────────

const RIDE = {
  pending_payment: words("Unpaid", "upcoming", "warning"),
  offering: FINDING_DRIVER,
  /** Paid, and Kadao looks for a driver closer to the pickup time. */
  scheduled: words("Scheduled", "upcoming", "primary"),
  accepted: DRIVER_ASSIGNED,
  /** Booked for another day: it has its driver, but nobody is on the way yet. */
  accepted_later: { ...DRIVER_ASSIGNED, phase: "upcoming", tone: "success" },
  in_progress: words("On the trip", "active", "primary"),
  completed: DONE,
  cancelled: CANCELLED,
  no_show: NO_SHOW,
} satisfies Record<string, StatusWords>;

/** The statuses a ride is saved with. Each `…Status` type here must cover the database: the typecheck fails when it does not. */
export type RideStatus = Exclude<keyof typeof RIDE, "scheduled" | "accepted_later">;

export function rideWords(b: { status: RideStatus; scheduled?: boolean; later?: boolean }): StatusWords {
  if (b.status === "offering" && b.scheduled) return RIDE.scheduled;
  if (b.status === "accepted" && b.later) return RIDE.accepted_later;
  return RIDE[b.status] ?? unknown(b.status);
}

/** A guest's pick-up, as the resort sees it. */
const PICKUP = {
  offering: FINDING_DRIVER,
  accepted: DRIVER_ASSIGNED,
  in_progress: ON_THE_WAY,
  completed: words("Arrived", "past", "success"),
  cancelled: CANCELLED,
  no_show: NO_SHOW,
} satisfies Record<string, StatusWords>;

export const pickupWords = (status: RideStatus): StatusWords => (PICKUP as Partial<Record<RideStatus, StatusWords>>)[status] ?? unknown(status);

// ───────────────────────── stays ─────────────────────────

const STAY = {
  deposit: words("Waiting for your deposit", "upcoming", "warning"),
  inquiry: words("Inquiry sent", "upcoming", "neutral"),
  answered: words("Answered", "past", "neutral"),
  requested: words("Waiting for the place", "upcoming", "warning"),
  not_answered: NOT_ANSWERED,
  confirmed: CONFIRMED,
  staying: words("Checked in", "active", "primary"),
  stayed: words("Stayed", "past", "success"),
  declined: DECLINED,
  cancelled: CANCELLED,
} satisfies Record<string, StatusWords>;

export type StayStatus = "inquiry" | "requested" | "confirmed" | "declined" | "cancelled";

export function stayWords(b: { status: StayStatus; checkIn: string; checkOut: string; done: boolean; answered: boolean; depositDue: boolean; closedBy?: string | null }, today: string): StatusWords {
  if (b.depositDue) return STAY.deposit;
  if (b.status === "inquiry") return b.answered ? STAY.answered : STAY.inquiry;
  if (b.status === "requested") return unansweredAfter(b.checkIn, today) ? STAY.not_answered : STAY.requested;
  if (b.status === "confirmed") return b.done || b.checkOut < today ? STAY.stayed : b.checkIn <= today ? STAY.staying : STAY.confirmed;
  if (b.status === "declined" && b.closedBy === "no_answer") return STAY.not_answered;
  return b.status === "declined" ? STAY.declined : b.status === "cancelled" ? STAY.cancelled : unknown(b.status);
}

/** The resort's own pages: a request waits for them, and so does a stay whose guest has left. */
const OWNER_STAY = {
  requested: WAITING_FOR_YOU,
  confirmed: CONFIRMED,
  to_complete: words("Ready to complete", "active", "warning"),
  completed: STAY.stayed,
} satisfies Record<string, StatusWords>;

export const ownerStayWords = (state: keyof typeof OWNER_STAY): StatusWords => OWNER_STAY[state];

// ───────────────────────── restaurant orders ─────────────────────────

export type OrderCanceller = "customer" | "restaurant" | "kadao";

const ORDER = {
  pending_payment: words("Unpaid", "upcoming", "warning"),
  requested: words("Waiting for the restaurant", "upcoming", "warning"),
  confirmed: CONFIRMED,
  preparing: words("Being prepared", "active", "primary"),
  cooking: words("Cooking", "active", "primary"),
  ready: words("Ready", "active", "success"),
  out_for_delivery: ON_THE_WAY,
  served: DONE,
  no_show: NO_SHOW,
  /** Pickup: the food waited and nobody came for it. */
  not_picked_up: words("Not picked up", "closed", "danger"),
  declined: words("Declined · refunded", "closed", "neutral"),
  expired: words("Not answered · refunded", "closed", "neutral"),
  cancelled: CANCELLED,
} satisfies Record<string, StatusWords>;

const cancelledBy = (who: string) => words(`Cancelled by ${who}`, "closed", "neutral");
const ORDER_CANCELLED = { customer: cancelledBy("you"), restaurant: cancelledBy("the restaurant"), kadao: cancelledBy("Kadao") } satisfies Record<OrderCanceller, StatusWords>;
const OWNER_ORDER_CANCELLED = { customer: cancelledBy("the customer"), restaurant: cancelledBy("you"), kadao: cancelledBy("Kadao") } satisfies Record<OrderCanceller, StatusWords>;

type OrderState = { status: OrderStatus; fulfillment: "dine_in" | "pickup" | "delivery"; cancelledBy?: OrderCanceller | null };

export function orderWords(o: OrderState): StatusWords {
  if (o.status === "cancelled" && o.cancelledBy) return ORDER_CANCELLED[o.cancelledBy];
  if (o.status === "no_show" && o.fulfillment === "pickup") return ORDER.not_picked_up;
  return ORDER[o.status] ?? unknown(o.status);
}

/** The restaurant's own pages. */
export function ownerOrderWords(o: OrderState): StatusWords {
  if (o.status === "requested") return WAITING_FOR_YOU;
  if (o.status === "cancelled" && o.cancelledBy) return OWNER_ORDER_CANCELLED[o.cancelledBy];
  return orderWords(o);
}

// ───────────────────────── events ─────────────────────────

const EVENT = {
  requested: words("Waiting for the place", "upcoming", "warning"),
  /** Not "Confirmed": a deposit may still be due. */
  accepted: words("Accepted", "upcoming", "success"),
  completed: DONE,
  declined: DECLINED,
  cancelled: CANCELLED,
  expired: NOT_ANSWERED,
} satisfies Record<string, StatusWords>;

/** "expired" is worked out by the server: nobody answered in time. */
export type EventStatus = keyof typeof EVENT;

export function eventWords(e: { status: EventStatus; date: string; completed: boolean }, today: string): StatusWords {
  if (e.status === "requested" && unansweredAfter(e.date, today)) return EVENT.expired;
  if (e.status === "accepted" && (e.completed || e.date < today)) return EVENT.completed;
  return EVENT[e.status] ?? unknown(e.status);
}

/** The place's own pages. An event stays "Accepted" until they mark it done: that releases the deposit. */
export const ownerEventWords = (e: { status: EventStatus; completed: boolean }): StatusWords =>
  e.status === "requested" ? WAITING_FOR_YOU : e.status === "accepted" && e.completed ? EVENT.completed : EVENT[e.status] ?? unknown(e.status);

// ───────────────────────── guide tours ─────────────────────────

const GUIDE = {
  requested: words("Waiting for the guide", "upcoming", "warning"),
  not_answered: NOT_ANSWERED,
  /** Accepted, and Kadao's booking fee is still to pay. */
  fee_due: words("Fee to pay", "upcoming", "warning"),
  accepted: CONFIRMED,
  completed: DONE,
  declined: DECLINED,
  cancelled: CANCELLED,
} satisfies Record<string, StatusWords>;

export type GuideBookingStatus = "requested" | "accepted" | "declined" | "cancelled" | "completed";

/** One status by itself (a filter), without its date or fee. */
export const guideStatusWords = (status: GuideBookingStatus): StatusWords => GUIDE[status];

export function guideWords(g: { status: GuideBookingStatus; date: string; feeUnpaid: boolean; closedBy?: string | null }, today: string): StatusWords {
  if (g.status === "requested" && unansweredAfter(g.date, today)) return GUIDE.not_answered;
  if (g.status === "declined" && g.closedBy === "no_answer") return GUIDE.not_answered;
  if (g.status === "accepted") {
    if (g.date < today) return GUIDE.completed;
    if (g.feeUnpaid) return GUIDE.fee_due;
    if (g.date === today) return { ...GUIDE.accepted, phase: "active" };
  }
  return GUIDE[g.status] ?? unknown(g.status);
}

/** Every word above, for the translation check. */
export const STATUS_LABELS: readonly string[] = [...new Set(
  [RIDE, PICKUP, STAY, OWNER_STAY, ORDER, ORDER_CANCELLED, OWNER_ORDER_CANCELLED, EVENT, GUIDE].flatMap((group) => Object.values<StatusWords>(group).map((w) => w.label)),
)];
