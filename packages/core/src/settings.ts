import type { TenantConfig } from "./tenant";

/**
 * Who manages which number (decided 2026-12-01):
 *  - Kadao fees (per service, the driver's share): an admin drafts, a Super Admin publishes.
 *  - Operations settings below: the admin saves a new version. Those agreed with TODA are entered
 *    with the TODA agreement reference.
 * Every change is a new version with an effective date; bookings keep the values they were made with.
 */

export type OpsGroup = "queue" | "tours" | "restaurants" | "stays" | "guides" | "refunds";
export type SettingUnit = "seconds" | "minutes" | "hours" | "days" | "count" | "percent" | "pesos" | "time";

export interface OpsSetting {
  /** Stored at settings[group][key]. Default stay deposit lives under fees (older versions). */
  group: OpsGroup | "fees";
  key: string;
  section: "Rides and the TODA line" | "Tours" | "Restaurants and events" | "Stays" | "Guides" | "Cash-outs";
  label: string;
  hint: string;
  unit: SettingUnit;
  min: number;
  max: number;
  /** Agreed with TODA: entered with the TODA agreement reference. */
  toda?: boolean;
}

const RIDES = "Rides and the TODA line" as const;
const REST = "Restaurants and events" as const;

export const OPS_SETTINGS: readonly OpsSetting[] = [
  { group: "queue", key: "acceptWindowSeconds", section: RIDES, label: "Accept window", hint: "Time a driver has to accept an offer.", unit: "seconds", min: 10, max: 120, toda: true },
  { group: "queue", key: "freeSkipsPerDay", section: RIDES, label: "Free skips per day", hint: "Declines that keep the driver's place in line.", unit: "count", min: 0, max: 10, toda: true },
  { group: "queue", key: "maxOfferRounds", section: RIDES, label: "Passes through the line", hint: "Full passes before a ride nobody takes is cancelled and refunded.", unit: "count", min: 1, max: 5, toda: true },
  { group: "queue", key: "dispatchWaitMinutes", section: RIDES, label: "Time to find a driver", hint: "A paid ride still without a driver is then cancelled and refunded.", unit: "minutes", min: 5, max: 120 },
  { group: "queue", key: "pickupTravelMinutes", section: RIDES, label: "Driver travel time", hint: "Expected time for an assigned driver to reach the pickup.", unit: "minutes", min: 5, max: 120, toda: true },
  { group: "queue", key: "pickupGraceMinutes", section: RIDES, label: "Grace time", hint: "After travel + grace, the tourist may ask for another driver or cancel.", unit: "minutes", min: 0, max: 60, toda: true },
  { group: "queue", key: "noShowWaitMinutes", section: RIDES, label: "Tourist no-show wait", hint: "How long the driver waits at the pickup before marking a no-show.", unit: "minutes", min: 5, max: 60, toda: true },
  { group: "queue", key: "missedOffersBeforeCheckout", section: RIDES, label: "Missed offers before check-out", hint: "Offers in a row with no answer that take the driver out of the line.", unit: "count", min: 1, max: 10, toda: true },
  { group: "queue", key: "driverAlertStrikes", section: RIDES, label: "Driver alert: cancels or late arrivals", hint: "This many in the window notifies the admins.", unit: "count", min: 1, max: 20 },
  { group: "queue", key: "driverAlertDays", section: RIDES, label: "Driver alert: window", hint: "Days counted for the driver alert.", unit: "days", min: 1, max: 60 },
  { group: "queue", key: "payWithinMinutes", section: RIDES, label: "Time to pay", hint: "After the pickup time (or booking), an unpaid ride can no longer be paid.", unit: "minutes", min: 5, max: 120 },
  { group: "queue", key: "maxUnpaidBookings", section: RIDES, label: "Unpaid bookings per tourist", hint: "Unpaid rides and tours a tourist may hold at once.", unit: "count", min: 1, max: 10 },
  { group: "queue", key: "returnGapMinutes", section: RIDES, label: "Gap before the way back", hint: "Minimum time between the way there and the way back.", unit: "minutes", min: 10, max: 240 },
  { group: "tours", key: "cutoffTime", section: "Tours", label: "Tour cutoff", hint: "Local time, HH:mm. Overtime counts after it.", unit: "time", min: 0, max: 0, toda: true },
  { group: "tours", key: "overtimePerHour", section: "Tours", label: "Overtime per started hour", hint: "Cash to the driver, only if the tourist confirms.", unit: "pesos", min: 0, max: 1000, toda: true },
  { group: "restaurants", key: "orderLeadMinutes", section: REST, label: "Order ahead at least", hint: "A pre-order is made at least this long before the visit.", unit: "minutes", min: 15, max: 1440 },
  { group: "restaurants", key: "orderMaxDaysAhead", section: REST, label: "Order up to", hint: "Days ahead a pre-order can be made.", unit: "days", min: 1, max: 60 },
  { group: "restaurants", key: "respondMinutes", section: REST, label: "Time for the restaurant to answer", hint: "Unanswered orders are refunded in full.", unit: "minutes", min: 15, max: 720 },
  { group: "restaurants", key: "payCutoffMinutes", section: REST, label: "Pay before the visit", hint: "An order must be paid at least this long before the visit.", unit: "minutes", min: 0, max: 240 },
  { group: "restaurants", key: "cookWindowMinutes", section: REST, label: "Cooking may start", hint: "At most this long before the visit (free cancellation ends then).", unit: "minutes", min: 30, max: 720 },
  { group: "restaurants", key: "noShowGraceMinutes", section: REST, label: "Customer no-show grace", hint: "A no-show can be recorded this long after the visit time.", unit: "minutes", min: 0, max: 180 },
  { group: "restaurants", key: "settleAfterHours", section: REST, label: "Settle open orders after", hint: "Orders left open are settled this long after the visit.", unit: "hours", min: 1, max: 72 },
  { group: "restaurants", key: "eventMaxDaysAhead", section: REST, label: "Event inquiries up to", hint: "Days ahead an event can be asked for.", unit: "days", min: 7, max: 365 },
  { group: "restaurants", key: "eventSettleDays", section: REST, label: "Release event deposits after", hint: "Days after the event a held deposit goes to the place.", unit: "days", min: 0, max: 14 },
  { group: "restaurants", key: "claimWindowHours", section: REST, label: "Claims: file within", hint: "Hours after the order is served that a customer can file a refund claim.", unit: "hours", min: 1, max: 168 },
  { group: "restaurants", key: "claimAnswerHours", section: REST, label: "Claims: restaurant answers within", hint: "After this, the customer may take the claim to Kadao.", unit: "hours", min: 1, max: 168 },
  { group: "restaurants", key: "claimEscalateHours", section: REST, label: "Claims: take to Kadao within", hint: "Hours after a decline (or after the restaurant's answer time ran out) that the customer can still ask Kadao to decide.", unit: "hours", min: 24, max: 720 },
  { group: "restaurants", key: "inPersonConfirmHours", section: REST, label: "Claims: refunded in person closes after", hint: "Unless the customer disputes it first.", unit: "hours", min: 1, max: 336 },
  { group: "fees", key: "depositPercent", section: "Stays", label: "Default stay deposit", hint: "For places that have not set their own deposit.", unit: "percent", min: 0, max: 100 },
  { group: "stays", key: "payWithinHours", section: "Stays", label: "Time to pay the deposit", hint: "Hours after the place confirms; an unpaid stay is then cancelled and the dates freed.", unit: "hours", min: 1, max: 72 },
  { group: "stays", key: "settleDays", section: "Stays", label: "Release stay deposits after", hint: "Days after check-out a held deposit goes to the place.", unit: "days", min: 0, max: 14 },
  { group: "guides", key: "bookAheadDays", section: "Guides", label: "Book a guide up to", hint: "Days ahead a guide can be requested.", unit: "days", min: 7, max: 180 },
  { group: "guides", key: "maxGroup", section: "Guides", label: "Largest group", hint: "Most people on one guided tour.", unit: "count", min: 1, max: 50 },
  { group: "refunds", key: "cashOutsBeforeFlag", section: "Cash-outs", label: "Cash-outs before review", hint: "Requests in 30 days before the next one is flagged.", unit: "count", min: 1, max: 10 },
];

export interface FeeSetting {
  key: keyof Pick<TenantConfig["fees"], "bookingFee" | "driverShareOfBookingFee" | "tourServiceFee" | "restaurantOrderFee" | "eventFee" | "stayFee">;
  label: string;
  hint: string;
  /** Pesos. */
  max: number;
}

/** Kadao's own fees: an admin drafts, a Super Admin publishes. */
export const FEE_SETTINGS: readonly FeeSetting[] = [
  { key: "bookingFee", label: "Ride booking fee", hint: "Paid online on top of the TODA fare.", max: 100 },
  { key: "driverShareOfBookingFee", label: "Driver's share of the ride fee", hint: "Paid out to the driver. At most the ride booking fee.", max: 100 },
  { key: "tourServiceFee", label: "Tour service fee", hint: "Paid online for a tour package.", max: 1000 },
  { key: "restaurantOrderFee", label: "Restaurant pre-order fee", hint: "Added to the meal total.", max: 200 },
  { key: "eventFee", label: "Event deposit fee", hint: "Added to an event-place deposit.", max: 500 },
  { key: "stayFee", label: "Stay deposit fee", hint: "Added to a stay deposit.", max: 500 },
];

export type FeeValues = { [K in FeeSetting["key"]]: number };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Problems with one operations value (null when fine). Pesos are given in centavos. */
export function opsSettingProblem(s: OpsSetting, value: number | string): string | null {
  if (s.unit === "time") return typeof value === "string" && TIME.test(value) ? null : "Use HH:mm (24 h).";
  if (typeof value !== "number" || !Number.isInteger(value)) return "Enter a whole number.";
  const [min, max] = s.unit === "pesos" ? [s.min * 100, s.max * 100] : [s.min, s.max];
  return value < min || value > max ? `Between ${s.min} and ${s.max}.` : null;
}

/** Problems with a fee schedule (centavos), by fee key. */
export function feeProblems(fees: FeeValues): Partial<Record<FeeSetting["key"], string>> {
  const out: Partial<Record<FeeSetting["key"], string>> = {};
  for (const f of FEE_SETTINGS) {
    const v = fees[f.key];
    if (!Number.isInteger(v) || v < 0 || v > f.max * 100) out[f.key] = `Between ₱0 and ₱${f.max}.`;
  }
  if (!out.driverShareOfBookingFee && fees.driverShareOfBookingFee > fees.bookingFee) out.driverShareOfBookingFee = "At most the ride booking fee.";
  return out;
}
