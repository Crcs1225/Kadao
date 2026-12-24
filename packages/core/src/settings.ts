import type { TenantConfig } from "./tenant";

/**
 * Who manages which number (decided 2026-12-01):
 *  - Kadao fees (per service, the driver's share): an admin drafts, a Super Admin publishes.
 *  - Operations settings below: the admin saves a new version with an approval reference.
 *  - Ride prices (private charters, 2026-12-07) live in the rate card (charter.ts), set by the Super Admin.
 * Every change is a new version with an effective date; bookings keep the values they were made with.
 */

export type OpsGroup = "queue" | "tours" | "restaurants" | "stays" | "guides" | "partners" | "refunds";
export type SettingUnit = "seconds" | "minutes" | "hours" | "days" | "count" | "percent" | "pesos" | "time";

export interface OpsSetting {
  /** Stored at settings[group][key]. Default stay deposit lives under fees (older versions). */
  group: OpsGroup | "fees";
  key: string;
  section: "Rides and the driver line" | "Tours" | "Restaurants and events" | "Stays" | "Guides" | "Partner reliability" | "Cash-outs";
  label: string;
  hint: string;
  unit: SettingUnit;
  min: number;
  max: number;
}

const RIDES = "Rides and the driver line" as const;
const REST = "Restaurants and events" as const;

export const OPS_SETTINGS: readonly OpsSetting[] = [
  { group: "queue", key: "acceptWindowSeconds", section: RIDES, label: "Time to accept a ride", hint: "Time a driver has to accept an offer.", unit: "seconds", min: 10, max: 120 },
  { group: "queue", key: "freeSkipsPerDay", section: RIDES, label: "Free skips per day", hint: "Declines that keep the driver's place in line.", unit: "count", min: 0, max: 10 },
  { group: "queue", key: "maxOfferRounds", section: RIDES, label: "Times to ask the whole line", hint: "Every driver is asked this many times. Then the ride is cancelled and refunded.", unit: "count", min: 1, max: 5 },
  { group: "queue", key: "dispatchWaitMinutes", section: RIDES, label: "Time to find a driver", hint: "A paid ride still without a driver is then cancelled and refunded.", unit: "minutes", min: 5, max: 120 },
  { group: "queue", key: "pickupTravelMinutes", section: RIDES, label: "Driver travel time", hint: "Expected time for an assigned driver to reach the pickup.", unit: "minutes", min: 5, max: 120 },
  { group: "queue", key: "pickupGraceMinutes", section: RIDES, label: "Extra waiting time", hint: "After the travel time and this, the tourist may ask for another driver or cancel.", unit: "minutes", min: 0, max: 60 },
  { group: "queue", key: "noShowWaitMinutes", section: RIDES, label: "Tourist no-show wait", hint: "How long the driver waits at the pickup before marking a no-show.", unit: "minutes", min: 5, max: 60 },
  { group: "queue", key: "missedOffersBeforeCheckout", section: RIDES, label: "Missed offers before check-out", hint: "Offers in a row with no answer that take the driver out of the line.", unit: "count", min: 1, max: 10 },
  { group: "queue", key: "driverAlertStrikes", section: RIDES, label: "Driver alert: cancels or late arrivals", hint: "Admins are told when a driver reaches this many.", unit: "count", min: 1, max: 20 },
  { group: "queue", key: "driverAlertDays", section: RIDES, label: "Driver alert: days counted", hint: "Days counted for the driver alert.", unit: "days", min: 1, max: 60 },
  { group: "queue", key: "payWithinMinutes", section: RIDES, label: "Time to pay", hint: "After the pickup time (or booking), an unpaid ride can no longer be paid.", unit: "minutes", min: 5, max: 120 },
  { group: "queue", key: "maxUnpaidBookings", section: RIDES, label: "Unpaid bookings per tourist", hint: "Unpaid rides and tours a tourist may hold at once.", unit: "count", min: 1, max: 10 },
  { group: "queue", key: "advanceAcceptMinutes", section: RIDES, label: "Time to answer a booked ride", hint: "For a ride booked more than 3 hours ahead (drivers are not always watching the app).", unit: "minutes", min: 5, max: 120 },
  { group: "queue", key: "freeCancelHours", section: RIDES, label: "Free cancellation until", hint: "Hours before pickup a tourist can cancel a booked ride for a full refund.", unit: "hours", min: 0, max: 168 },
  { group: "queue", key: "lateCancelPercent", section: RIDES, label: "Late cancellation: driver keeps", hint: "Percent of the fare paid to the driver when the tourist cancels later (Kadao keeps its fee).", unit: "percent", min: 0, max: 100 },
  { group: "queue", key: "returnGapMinutes", section: RIDES, label: "Gap before the way back", hint: "Minimum time between the way there and the way back.", unit: "minutes", min: 10, max: 240 },
  { group: "tours", key: "cutoffTime", section: "Tours", label: "Tour end time", hint: "Overtime counts after this time.", unit: "time", min: 0, max: 0 },
  { group: "tours", key: "overtimePerHour", section: "Tours", label: "Overtime per started hour", hint: "Cash to the driver, only if the tourist confirms.", unit: "pesos", min: 0, max: 1000 },
  { group: "restaurants", key: "orderLeadMinutes", section: REST, label: "Order ahead at least", hint: "A pre-order is made at least this long before the visit.", unit: "minutes", min: 15, max: 1440 },
  { group: "restaurants", key: "orderMaxDaysAhead", section: REST, label: "Order up to", hint: "Days ahead a pre-order can be made.", unit: "days", min: 1, max: 60 },
  { group: "restaurants", key: "respondMinutes", section: REST, label: "Time for the restaurant to answer", hint: "Unanswered orders are refunded in full.", unit: "minutes", min: 15, max: 720 },
  { group: "restaurants", key: "payCutoffMinutes", section: REST, label: "Pay before the visit", hint: "An order must be paid at least this long before the visit.", unit: "minutes", min: 0, max: 240 },
  { group: "restaurants", key: "cookWindowMinutes", section: REST, label: "Cooking may start", hint: "At most this long before the visit (free cancellation ends then).", unit: "minutes", min: 30, max: 720 },
  { group: "restaurants", key: "noShowGraceMinutes", section: REST, label: "Wait before a no-show", hint: "A no-show can be recorded this long after the visit time.", unit: "minutes", min: 0, max: 180 },
  { group: "restaurants", key: "settleAfterHours", section: REST, label: "Close open orders after", hint: "Orders left open are closed this long after the visit.", unit: "hours", min: 1, max: 72 },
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
  { group: "guides", key: "payWithinHours", section: "Guides", label: "Time to pay the guide fee", hint: "Hours after the guide accepts; an unpaid tour is then cancelled and the day freed.", unit: "hours", min: 1, max: 72 },
  { group: "guides", key: "lateCancelGuidePercent", section: "Guides", label: "Guide's share of a late cancellation", hint: "Of Kadao's fee kept when a tourist cancels less than 24 hours before, the percent paid to the guide.", unit: "percent", min: 0, max: 100 },
  { group: "guides", key: "maxGroup", section: "Guides", label: "Largest group", hint: "Most people on one guided tour.", unit: "count", min: 1, max: 50 },
  { group: "partners", key: "alertStrikes", section: "Partner reliability", label: "Missed bookings before an alert", hint: "Cancelled or unanswered bookings of one resort, restaurant or guide that alert the admins.", unit: "count", min: 1, max: 10 },
  { group: "partners", key: "alertDays", section: "Partner reliability", label: "Days counted", hint: "Missed bookings from this many past days count.", unit: "days", min: 7, max: 90 },
  { group: "refunds", key: "cashOutsBeforeFlag", section: "Cash-outs", label: "Cash-outs before review", hint: "Requests in 30 days before the next one is flagged.", unit: "count", min: 1, max: 10 },
];

export interface FeeSetting {
  key: keyof Pick<TenantConfig["fees"], "bookingFee" | "driverShareOfBookingFee" | "rideCommissionBps" | "tourServiceFee" | "restaurantOrderFee" | "eventFee" | "stayFee" | "guideFee" | "stayFeeBps" | "restaurantOrderFeeBps" | "eventFeeBps" | "guideFeeBps" | "gatewayFeeBps" | "gatewayFixedFee">;
  label: string;
  hint: string;
  /** Pesos (stored in centavos) or a percent (stored in basis points: 100 = 1%). */
  unit: "pesos" | "percent";
  /** In the unit: pesos or percent. */
  max: number;
  /** No longer charged: kept in stored schedules, hidden from the forms (tour packages, retired 2026-12-11). */
  retired?: boolean;
}

/** Kadao's own fees: an admin drafts, a Super Admin publishes. */
export const FEE_SETTINGS: readonly FeeSetting[] = [
  { key: "bookingFee", label: "Ride booking fee", hint: "Kadao's fee on each ride, paid online with the fare.", unit: "pesos", max: 100 },
  { key: "driverShareOfBookingFee", label: "Driver's share of the ride fee", hint: "Paid out to the driver. At most the ride booking fee.", unit: "pesos", max: 100 },
  { key: "rideCommissionBps", label: "Kadao commission on ride fares", hint: "Percent of each ride fare Kadao keeps; the driver is paid the rest.", unit: "percent", max: 30 },
  { key: "tourServiceFee", label: "Tour service fee", hint: "Tour packages are no longer sold (2026-12-11).", unit: "pesos", max: 1000, retired: true },
  { key: "restaurantOrderFee", label: "Restaurant pre-order fee", hint: "Added to the meal total.", unit: "pesos", max: 200 },
  { key: "eventFee", label: "Event deposit fee", hint: "Added to an event-place deposit.", unit: "pesos", max: 500 },
  { key: "stayFee", label: "Stay deposit fee", hint: "Added to a stay deposit.", unit: "pesos", max: 500 },
  { key: "stayFeeBps", label: "Stay fee: percent of the stay", hint: "Kadao's stay fee is the higher of the flat fee and this percent of the stay's total. 0 = flat fee only.", unit: "percent", max: 20 },
  { key: "restaurantOrderFeeBps", label: "Pre-order fee: percent of the meals", hint: "The higher of the flat pre-order fee and this percent of the meals. 0 = flat fee only.", unit: "percent", max: 20 },
  { key: "eventFeeBps", label: "Event fee: percent of the deposit", hint: "The higher of the flat event fee and this percent of the deposit. 0 = flat fee only.", unit: "percent", max: 20 },
  { key: "guideFee", label: "Guide booking fee", hint: "Paid online once the guide accepts; the guide is paid in cash on the day.", unit: "pesos", max: 500 },
  { key: "guideFeeBps", label: "Guide fee: percent of the tour", hint: "The higher of the flat guide fee and this percent of the guide's price. 0 = flat fee only.", unit: "percent", max: 20 },
  { key: "gatewayFeeBps", label: "Payment gateway: percent", hint: "What the payment provider charges on each online payment. 0 while QR payments are confirmed by hand.", unit: "percent", max: 10 },
  { key: "gatewayFixedFee", label: "Payment gateway: fixed fee", hint: "What the payment provider charges per payment, on top of its percent.", unit: "pesos", max: 50 },
];

export type FeeValues = { [K in FeeSetting["key"]]: number };

/** The fees people set and read; retired ones keep their stored value. */
export const SHOWN_FEES = FEE_SETTINGS.filter((f) => !f.retired);

export type FeeService = "stay" | "restaurantOrder" | "event" | "guide";
const FLAT = { stay: "stayFee", restaurantOrder: "restaurantOrderFee", event: "eventFee", guide: "guideFee" } as const;
const PERCENT = { stay: "stayFeeBps", restaurantOrder: "restaurantOrderFeeBps", event: "eventFeeBps", guide: "guideFeeBps" } as const;

/**
 * Kadao's fee on a booking: the higher of the service's flat fee and its percent of `base` (centavos), rounded up to
 * the centavo. Nothing booked, no fee.
 */
export function serviceFee(service: FeeService, fees: Pick<FeeValues, (typeof FLAT)[FeeService] | (typeof PERCENT)[FeeService]>, base: number): number {
  if (base <= 0) return 0;
  return Math.max(fees[FLAT[service]], Math.ceil((base * fees[PERCENT[service]]) / 10_000));
}

/** Booking amounts (centavos) the fee check tries: ₱100 to ₱200,000. */
const SAMPLE_BOOKINGS = [10_000, 50_000, 100_000, 300_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000, 20_000_000];

/**
 * The first booking amount on which Kadao's fee for the service would not cover the payment gateway's cost, or null.
 * Kadao keeps only the fee; the gateway charges on all that is paid online (a guide's fee is paid alone).
 */
export function feeLoss(service: FeeService, fees: FeeValues): { base: number; fee: number; cost: number } | null {
  for (const base of SAMPLE_BOOKINGS) {
    const fee = serviceFee(service, fees, base);
    if (fee === 0) continue;
    const cost = gatewayCost(service === "guide" ? fee : base + fee, fees);
    if (fee < cost) return { base, fee, cost };
  }
  return null;
}

/** A fee as people read it: ₱12.50 or 2.5%. */
export function formatFee(setting: Pick<FeeSetting, "unit">, value: number | undefined): string {
  const v = value ?? 0;
  if (setting.unit === "percent") return `${(v / 100).toLocaleString("en-PH", { maximumFractionDigits: 2 })}%`;
  return `₱${(v / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** What the payment gateway keeps from an online payment of `amount` centavos (0 when nothing is paid online). */
export function gatewayCost(amount: number, fees: Pick<FeeValues, "gatewayFeeBps" | "gatewayFixedFee">): number {
  return amount > 0 ? Math.ceil((amount * fees.gatewayFeeBps) / 10_000) + fees.gatewayFixedFee : 0;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Problems with one operations value (null when fine). Pesos are given in centavos. */
export function opsSettingProblem(s: OpsSetting, value: number | string): string | null {
  if (s.unit === "time") return typeof value === "string" && TIME.test(value) ? null : "Use HH:mm (24 h).";
  if (typeof value !== "number" || !Number.isInteger(value)) return "Enter a whole number.";
  const [min, max] = s.unit === "pesos" ? [s.min * 100, s.max * 100] : [s.min, s.max];
  return value < min || value > max ? `Between ${s.min} and ${s.max}.` : null;
}

/**
 * Problems with a fee schedule (centavos and basis points), by fee key. Besides the limits, Kadao's
 * share of every payment must cover what the payment gateway keeps, so no booking runs at a loss:
 *  - a ride: Kadao keeps its part of the booking fee plus the commission on the fare, and the gateway
 *    charges on the fare plus the fee. That holds for every fare when the commission is at least the
 *    gateway percent and Kadao's part of the fee covers the gateway's cost on the fee alone;
 *  - stays, pre-orders, events and guides: Kadao keeps only its fee, while the gateway charges on everything paid
 *    online (the business's share plus the fee; a guide's fee is paid alone). Checked on bookings from ₱100 to
 *    ₱200,000 (decided 2026-12-11), so a percent gateway fee needs a percent Kadao fee to match.
 */
export function feeProblems(fees: FeeValues): Partial<Record<FeeSetting["key"], string>> {
  const out: Partial<Record<FeeSetting["key"], string>> = {};
  for (const f of FEE_SETTINGS) {
    const v = fees[f.key];
    if (!Number.isInteger(v) || v < 0 || v > f.max * 100) out[f.key] = f.unit === "percent" ? `Between 0% and ${f.max}% (up to 2 decimals).` : `Between ₱0 and ₱${f.max}.`;
  }
  if (Object.keys(out).length) return out;
  if (fees.driverShareOfBookingFee > fees.bookingFee) out.driverShareOfBookingFee = "At most the ride booking fee.";
  const kadaoFeePart = fees.bookingFee - fees.driverShareOfBookingFee;
  if (fees.rideCommissionBps < fees.gatewayFeeBps) {
    out.rideCommissionBps = `At least the gateway's ${formatFee({ unit: "percent" }, fees.gatewayFeeBps)}, or Kadao loses money on longer rides.`;
  }
  const rideCost = gatewayCost(fees.bookingFee, fees) || fees.gatewayFixedFee;
  if (!out.driverShareOfBookingFee && kadaoFeePart < rideCost) {
    out.driverShareOfBookingFee = `Kadao's part of the ride fee (${formatFee({ unit: "pesos" }, kadaoFeePart)}) must cover the gateway's ${formatFee({ unit: "pesos" }, rideCost)} per ride.`;
  }
  for (const service of ["stay", "restaurantOrder", "event", "guide"] as const) {
    const loss = feeLoss(service, fees);
    if (!loss) continue;
    // A percent below the gateway's loses on large bookings whatever the flat fee: point at the percent then.
    const key = service !== "guide" && fees[PERCENT[service]] <= fees.gatewayFeeBps && fees.gatewayFeeBps > 0 ? PERCENT[service] : FLAT[service];
    out[key] = `On a ${formatFee({ unit: "pesos" }, loss.base)} booking, Kadao's ${formatFee({ unit: "pesos" }, loss.fee)} fee does not cover the gateway's ${formatFee({ unit: "pesos" }, loss.cost)}. Raise the flat fee or the percent.`;
  }
  return out;
}
