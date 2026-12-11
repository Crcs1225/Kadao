import type { Centavos } from "./money";
import { pesos } from "./money";

/** A tenant is a municipality. Every record belongs to one. */
/** The first town. Code that needs "the town" before anyone signs in uses this, never a written-out name. */
export const DEFAULT_TENANT = "bolinao";

export interface TenantConfig {
  id: string;
  name: string;
  timezone: string;
  queue: {
    /** Seconds a driver has to accept an offer. */
    acceptWindowSeconds: number;
    /** Declines per day that keep the driver's place in line. */
    freeSkipsPerDay: number;
    /** Minutes an assigned driver is expected to need to reach the pickup. */
    pickupTravelMinutes: number;
    /** Extra minutes the tourist waits before they may rebook or cancel. */
    pickupGraceMinutes: number;
    /** Offers in a row left unanswered (no accept, no decline) before the driver is checked out. */
    missedOffersBeforeCheckout: number;
    /** Full passes through the line before a ride nobody takes is cancelled. */
    maxOfferRounds: number;
    /** Minutes a paid ride may look for a driver before it is cancelled and refunded. */
    dispatchWaitMinutes: number;
    /** Minutes after the pickup before the driver may mark the tourist a no-show. */
    noShowWaitMinutes: number;
    /** Minutes after the pickup time (or booking) an unpaid ride can still be paid. */
    payWithinMinutes: number;
    /** Unpaid ride and tour bookings a tourist may hold at once. */
    maxUnpaidBookings: number;
    /** Minimum minutes between the way there and the way back of a two-way ride. */
    returnGapMinutes: number;
    /** Driver cancels and late arrivals in the window that alert the admins. */
    driverAlertStrikes: number;
    driverAlertDays: number;
    /** Minutes a driver has to answer an offer for a charter booked more than 3 hours ahead. */
    advanceAcceptMinutes: number;
    /** A booked charter can be cancelled for free until this many hours before pickup. */
    freeCancelHours: number;
    /** Cancelled later: the driver keeps this percent of the fare. */
    lateCancelPercent: number;
  };
  fees: {
    /** Kadao's booking fee on a ride, paid online with the fare. */
    bookingFee: Centavos;
    /** Part of the ride booking fee paid out to the driver. */
    driverShareOfBookingFee: Centavos;
    /** Kadao's fee on tour / arkila bookings. */
    tourServiceFee: Centavos;
    /** Kadao's fee on a restaurant pre-order. */
    restaurantOrderFee: Centavos;
    /** Kadao's fee on an event-place deposit. */
    eventFee: Centavos;
    /** Kadao's fee on a stay deposit. */
    stayFee: Centavos;
    /** Kadao's fee on a guided tour, paid online once the guide accepts (decided 2026-12-11). */
    guideFee: Centavos;
    /**
     * Percent of what is booked (basis points), per service: Kadao's fee is the higher of the flat fee and this
     * (decided 2026-12-11). 0 = the flat fee only. The base: the stay's total, the meals, the event deposit, the guide's price.
     */
    stayFeeBps: number;
    restaurantOrderFeeBps: number;
    eventFeeBps: number;
    guideFeeBps: number;
    /** Default stay deposit, 0-100, for a place that has not set its own. */
    depositPercent: number;
    /** Kadao's commission on a ride fare, in basis points (100 = 1%): kept from the driver's pay. */
    rideCommissionBps: number;
    /** What the payment gateway charges on each online payment: a percent (basis points)… */
    gatewayFeeBps: number;
    /** …plus a fixed amount per payment. Kadao's share must never fall below this cost. */
    gatewayFixedFee: Centavos;
  };
  tours: {
    /** Local time, "HH:mm". */
    cutoffTime: string;
    overtimePerHour: Centavos;
  };
  restaurants: {
    /** A pre-order is made at least this long before the visit. */
    orderLeadMinutes: number;
    orderMaxDaysAhead: number;
    /** The restaurant answers a paid order within this time (or at the visit, if sooner). */
    respondMinutes: number;
    /** The customer pays at least this long before the visit. */
    payCutoffMinutes: number;
    /** An order the restaurant leaves open is settled this long after the visit. */
    settleAfterHours: number;
    /** Cooking (which ends free cancellation) starts at most this long before the visit. */
    cookWindowMinutes: number;
    /** A no-show can be recorded this long after the visit time. */
    noShowGraceMinutes: number;
    eventMaxDaysAhead: number;
    /** A paid event deposit still held this many days after the event is released to the place. */
    eventSettleDays: number;
    /** P2-14: a claim can be filed this long after the order is served. */
    claimWindowHours: number;
    /** P2-14: the restaurant answers a claim within this time; after it the customer may escalate. */
    claimAnswerHours: number;
    /** P2-14: after a decline, or after an unanswered claim's answer time, the customer may escalate this long. */
    claimEscalateHours: number;
    /** P2-14: an "refunded in person" answer closes on its own after this time unless the customer disputes it. */
    inPersonConfirmHours: number;
  };
  stays: {
    /** A paid stay deposit still held this many days after check-out is released to the place. */
    settleDays: number;
    /** Hours after the place confirms that the guest has to pay the deposit (decided 2026-12-07: 24). */
    payWithinHours: number;
  };
  /** Partner reliability (decided 2026-12-11): strikes within `alertDays` that alert the admins. Drivers have theirs in `queue`. */
  partners: {
    alertStrikes: number;
    alertDays: number;
  };
  guides: {
    /** Hours to pay Kadao's fee after the guide accepts (never later than the tour's start). */
    payWithinHours: number;
    /** Of Kadao's fee kept on a late tourist cancellation, the percent paid to the guide for the day they kept free (decided 2026-12-11). */
    lateCancelGuidePercent: number;
    bookAheadDays: number;
    maxGroup: number;
  };
  refunds: {
    /** Cash-out requests in 30 days before the next one is flagged for review. */
    cashOutsBeforeFlag: number;
  };
}

/** Settings groups added after the first versions were saved: stored versions without them use these. */
export const OPS_DEFAULTS = {
  queue: {
    pickupTravelMinutes: 15, pickupGraceMinutes: 10, missedOffersBeforeCheckout: 3, maxOfferRounds: 2, dispatchWaitMinutes: 30,
    noShowWaitMinutes: 15, payWithinMinutes: 30, maxUnpaidBookings: 3, returnGapMinutes: 30, driverAlertStrikes: 3, driverAlertDays: 7,
    advanceAcceptMinutes: 15, freeCancelHours: 24, lateCancelPercent: 50,
  },
  restaurants: {
    orderLeadMinutes: 60, orderMaxDaysAhead: 14, respondMinutes: 120, payCutoffMinutes: 15, settleAfterHours: 12,
    cookWindowMinutes: 180, noShowGraceMinutes: 30, eventMaxDaysAhead: 180, eventSettleDays: 2,
    claimWindowHours: 48, claimAnswerHours: 48, claimEscalateHours: 168, inPersonConfirmHours: 72,
  },
  stays: { settleDays: 2, payWithinHours: 24 },
  guides: { bookAheadDays: 60, maxGroup: 20, payWithinHours: 24, lateCancelGuidePercent: 100 },
  partners: { alertStrikes: 3, alertDays: 30 },
  refunds: { cashOutsBeforeFlag: 2 },
  /** Fees added after the first schedules: none (QR payments confirmed by hand cost nothing). */
  fees: { rideCommissionBps: 0, gatewayFeeBps: 0, gatewayFixedFee: 0, guideFee: 2000, stayFeeBps: 0, restaurantOrderFeeBps: 0, eventFeeBps: 0, guideFeeBps: 0 },
} as const satisfies { [G in "queue" | "restaurants" | "stays" | "guides" | "partners" | "refunds" | "fees"]: Partial<TenantConfig[G]> };

/** @deprecated use OPS_DEFAULTS.queue */
export const QUEUE_DEFAULTS = OPS_DEFAULTS.queue;

/** Example values from the business plan. Kadao sets the real values. */
export const BOLINAO_PILOT: TenantConfig = {
  id: "bolinao",
  name: "Bolinao, Pangasinan",
  timezone: "Asia/Manila",
  queue: { acceptWindowSeconds: 30, freeSkipsPerDay: 3, ...OPS_DEFAULTS.queue },
  fees: {
    bookingFee: pesos(10),
    driverShareOfBookingFee: pesos(5),
    tourServiceFee: pesos(100),
    restaurantOrderFee: pesos(10),
    eventFee: pesos(10),
    stayFee: pesos(10),
    depositPercent: 30,
    ...OPS_DEFAULTS.fees,
  },
  tours: { cutoffTime: "17:00", overtimePerHour: pesos(100) },
  restaurants: { ...OPS_DEFAULTS.restaurants },
  stays: { ...OPS_DEFAULTS.stays },
  guides: { ...OPS_DEFAULTS.guides },
  partners: { ...OPS_DEFAULTS.partners },
  refunds: { ...OPS_DEFAULTS.refunds },
};
export const SERVICE_LABELS = {
  rides: "Rides",
  stays: "Stays",
  restaurants: "Restaurants",
  guides: "Local guides",
  tours: "Tours",
} as const;

export type LaunchService = keyof typeof SERVICE_LABELS;
