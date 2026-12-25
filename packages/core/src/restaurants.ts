import type { Centavos } from "./money";

/**
 * P2-12 restaurants and menus. Pre-orders (P2-13), refund claims (P2-14) and payouts (P2-15) build
 * on these rules; see docs/roadmap/phase-2-expand-bolinao.md.
 */

export type RestaurantStatus = "pending" | "approved" | "suspended";

export const MENU_CATEGORIES = ["Starters", "Mains", "Seafood", "Rice and noodles", "Desserts", "Drinks", "Sets"] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

/** Highest menu price accepted (₱20,000): above this is almost certainly a typo. */
export const MAX_MENU_PRICE: Centavos = 2_000_000;

/** Only restaurants the admin approved are shown to tourists (TC-P2-12-01). */
export const restaurantListable = (r: { status: RestaurantStatus }) => r.status === "approved";

export interface MenuItemInput {
  name: string;
  description: string;
  category: string;
  price: Centavos;
  serves: number | null;
}

export type MenuItemProblem = "name" | "description" | "category" | "price" | "serves";

/** What is wrong with a menu item, if anything (empty list = valid). */
export function menuItemProblems(item: MenuItemInput): MenuItemProblem[] {
  const problems: MenuItemProblem[] = [];
  const name = item.name.trim();
  if (name.length < 2 || name.length > 80) problems.push("name");
  if (item.description.trim().length > 300) problems.push("description");
  if (!(MENU_CATEGORIES as readonly string[]).includes(item.category)) problems.push("category");
  if (!Number.isInteger(item.price) || item.price <= 0 || item.price > MAX_MENU_PRICE) problems.push("price");
  if (item.serves !== null && (!Number.isInteger(item.serves) || item.serves < 1 || item.serves > 30)) problems.push("serves");
  return problems;
}

/** An item can be ordered only while it is marked available at an approved restaurant (TC-P2-12-02). */
export const menuItemOrderable = (restaurant: { status: RestaurantStatus; acceptsPreorders: boolean }, item: { available: boolean }) =>
  restaurantListable(restaurant) && restaurant.acceptsPreorders && item.available;

// ───────────────────────── services and fulfillment (P2-13, P2-16) ─────────────────────────

/** How a pre-ordered meal reaches the customer. Each restaurant chooses which ones it offers. */
export const FULFILLMENT_METHODS = ["dine_in", "pickup", "delivery"] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

export interface FulfillmentSettings {
  dineIn: boolean;
  pickup: boolean;
  delivery: boolean;
}

/** Restaurants listed before fulfillment settings existed take dine-in pre-orders only. */
export const DEFAULT_FULFILLMENT: FulfillmentSettings = { dineIn: true, pickup: false, delivery: false };

/** Highest delivery fee a restaurant can set (₱500). */
export const MAX_DELIVERY_FEE: Centavos = 50_000;

export function offersFulfillment(settings: FulfillmentSettings, method: FulfillmentMethod) {
  return method === "dine_in" ? settings.dineIn : method === "pickup" ? settings.pickup : settings.delivery;
}

export function offeredFulfillment(settings: FulfillmentSettings): FulfillmentMethod[] {
  return FULFILLMENT_METHODS.filter((m) => offersFulfillment(settings, m));
}

export type ServiceSettingsProblem = "fulfillment" | "deliveryFee" | "deliveryArea" | "riders" | "eventCapacity" | "eventDetails";

/** What is wrong with a restaurant's service settings (empty list = valid). */
export function serviceSettingsProblems(s: {
  acceptsPreorders: boolean;
  fulfillment: FulfillmentSettings;
  deliveryFee: Centavos;
  deliveryArea: string;
  acceptsEvents: boolean;
  eventCapacity: number;
  eventDetails: string;
  /** Active riders the restaurant registered. Delivery is only offered with the restaurant's own riders. */
  activeRiders?: number;
}): ServiceSettingsProblem[] {
  const problems: ServiceSettingsProblem[] = [];
  if (s.acceptsPreorders && offeredFulfillment(s.fulfillment).length === 0) problems.push("fulfillment");
  if (!Number.isInteger(s.deliveryFee) || s.deliveryFee < 0 || s.deliveryFee > MAX_DELIVERY_FEE) problems.push("deliveryFee");
  const area = s.deliveryArea.trim();
  if (s.fulfillment.delivery ? area.length < 3 || area.length > 200 : area.length > 200) problems.push("deliveryArea");
  if (s.fulfillment.delivery && (s.activeRiders ?? 0) < 1) problems.push("riders");
  if (s.acceptsEvents ? !Number.isInteger(s.eventCapacity) || s.eventCapacity < 2 || s.eventCapacity > 500 : s.eventCapacity < 0) problems.push("eventCapacity");
  if (s.eventDetails.trim().length > 600) problems.push("eventDetails");
  return problems;
}

// ───────────────────────── order phases (P2-13) ─────────────────────────

/**
 * Kitchen phases the customer follows live, like a food delivery app. The customer can cancel
 * (full refund) until cooking starts; from cooking on the food is being made and stays paid,
 * whether or not the customer comes. "Ready" means the customer can come any time.
 */
export type OrderStatus =
  | "pending_payment" | "requested" | "confirmed" | "preparing" | "cooking" | "ready" | "out_for_delivery"
  | "served" | "no_show" | "declined" | "expired" | "cancelled";

/** The phases an order moves through after the restaurant accepts it, for each way of serving. */
export function orderPhases(fulfillment: FulfillmentMethod): OrderStatus[] {
  return fulfillment === "delivery"
    ? ["confirmed", "preparing", "cooking", "ready", "out_for_delivery", "served"]
    : ["confirmed", "preparing", "cooking", "ready", "served"];
}

/** The next kitchen phase the restaurant can move the order to (null when only "served" or "no-show" remain). */
export function nextOrderPhase(status: OrderStatus, fulfillment: FulfillmentMethod): OrderStatus | null {
  const phases = orderPhases(fulfillment);
  const i = phases.indexOf(status);
  if (i === -1) return null;
  const next = phases[i + 1];
  return next && next !== "served" ? next : null;
}

/**
 * Cooking can start at most this long before the visit. Until then the customer can still cancel
 * for a full refund, so a kitchen cannot lock in an order days ahead by marking it "cooking".
 */
export const COOK_WINDOW_MS = 3 * 60 * 60 * 1000;
/** A no-show can be recorded only this long after the visit time (the customer may run late). */
export const NO_SHOW_GRACE_MS = 30 * 60 * 1000;

/** The windows are tenant settings (restaurants.cookWindowMinutes, noShowGraceMinutes); the constants are their defaults. */
export const canStartCooking = (visitAt: number, now: number, windowMs: number = COOK_WINDOW_MS) => now >= visitAt - windowMs;
/** A pre-order whose payment is confirmed later than this before the visit is refunded: the restaurant has no time to answer it. */
export const MIN_ANSWER_MS = 15 * 60 * 1000;
export const timeToAnswerOrder = (visitAt: number, now: number) => visitAt - now >= MIN_ANSWER_MS;
export const canRecordNoShow = (visitAt: number, now: number, graceMs: number = NO_SHOW_GRACE_MS) => now >= visitAt + graceMs;

// ───────────────────────── refund claims (P2-14) ─────────────────────────

export const CLAIM_REASONS = ["missing_item", "wrong_item", "quality", "other"] as const;
export type ClaimReason = (typeof CLAIM_REASONS)[number];
export const CLAIM_REASON_LABEL: Record<ClaimReason, string> = { missing_item: "Missing item", wrong_item: "Wrong item", quality: "Quality", other: "Other" };
export const MAX_CLAIM_PHOTOS = 4;

/** Problems with a claim before it is filed (TC-P2-14-01: never more than the items total). */
export function claimProblems(c: { amount: number; itemsTotal: number; details: string; photos: number }): ("amount" | "details" | "photos")[] {
  const out: ("amount" | "details" | "photos")[] = [];
  if (!Number.isInteger(c.amount) || c.amount < 1 || c.amount > c.itemsTotal) out.push("amount");
  const d = c.details.trim();
  if (d.length < 5 || d.length > 1000) out.push("details");
  if (c.photos > MAX_CLAIM_PHOTOS) out.push("photos");
  return out;
}

/** The customer can cancel for a full refund until cooking starts (TC-P2-13-02/03). */

/**
 * When the restaurant can close an order (TC-P2-13-04, TC-P2-13-07). Dine-in and pickup: served once
 * ready; no-show once cooking. Delivery: delivered only after it went out with a rider, and a
 * no-show only when the rider could not hand it over.
 */
export function canCloseOrder(status: OrderStatus, outcome: "served" | "no_show", fulfillment: FulfillmentMethod) {
  if (fulfillment === "delivery") return status === "out_for_delivery";
  if (outcome === "served") return status === "ready";
  return status === "cooking" || status === "ready";
}

// ───────────────────────── stays ─────────────────────────

export interface StayPromo { id: string; name: string; percent: number; flatAmount?: number; roomId?: string; from: string; through: string }

const DAY = 86_400_000;
const nextDate = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

/** Nights between two calendar dates (check-in to check-out). */
export const stayNights = (checkIn: string, checkOut: string) => Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / DAY);

/**
 * The stay price: nightly rate × nights, minus the best promo that covers the whole stay (the
 * highest percent; ties go to the lowest id). The discount is rounded to whole centavos.
 */
export function priceStay(input: { nightlyRate: number; checkIn: string; checkOut: string; promos: readonly StayPromo[]; roomId?: string }) {
  const subtotal = input.nightlyRate * stayNights(input.checkIn, input.checkOut);
  const offers = input.promos
    .filter((p) => (!p.roomId || p.roomId === input.roomId) && p.from <= input.checkIn && p.through >= input.checkIn && nextDate(p.through) >= input.checkOut)
    .map((promo) => ({ promo, discount: Math.min(subtotal, promo.flatAmount ?? Math.round(subtotal * promo.percent / 100)) }))
    .sort((a, b) => b.discount - a.discount || a.promo.id.localeCompare(b.promo.id));
  const best = offers[0];
  return { nightlyRate: input.nightlyRate, discount: best?.discount ?? 0, total: subtotal - (best?.discount ?? 0), promoName: best?.promo.name ?? null };
}

// ───────────────────────── live locations ─────────────────────────

/** A live position (driver, rider or passenger) and when it was taken. */
export interface LivePoint { lat: number; lng: number; at: number }

/** Positions older than this are not drawn on maps. */
export const LIVE_POINT_FRESH_MS = 3 * 60_000;

export const isFreshPoint = (p: { at: number } | null | undefined, now: number) => !!p && now - p.at < LIVE_POINT_FRESH_MS;

/** Kadao operates in the Philippines: anything outside is a bad GPS reading or a spoofed call. */
export const PHILIPPINES_BOUNDS = { minLat: 4.5, maxLat: 21.5, minLng: 116, maxLng: 127 } as const;

export function inServiceArea(lat: number, lng: number) {
  const b = PHILIPPINES_BOUNDS;
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}

// ───────────────────────── request status ─────────────────────────

/**
 * Shared rule for requests waiting on a business (stays, events, guides): once its date has passed
 * without an answer, it is closed as "Not answered".
 */
export const unansweredAfter = (date: string, today: string) => date < today;

// ───────────────────────── opening hours ─────────────────────────

/**
 * A restaurant's weekly opening hours: one daily window ("HH:MM", Manila time) and the weekdays it
 * is closed (0 = Sunday … 6 = Saturday). Pre-orders are accepted only for times inside the window
 * on an open day. A window that ends at or before it opens is not allowed (no past-midnight hours).
 */
export interface OpeningHours { open: string; close: string; closedDays: number[] }

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function openingHoursValid(h: OpeningHours) {
  const days = new Set(h.closedDays);
  return HHMM.test(h.open) && HHMM.test(h.close) && h.open < h.close
    && h.closedDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && days.size === h.closedDays.length && days.size < 7;
}

/** Weekday (0 = Sunday) of a calendar date "YYYY-MM-DD". */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Whether the restaurant is open at a tenant-local date and time (the close time itself is closed). */
export const openAt = (h: OpeningHours, date: string, time: string) =>
  !h.closedDays.includes(weekdayOf(date)) && time >= h.open && time < h.close;

const clock = (hhmm: string) => {
  const [hh, mm] = hhmm.split(":").map(Number) as [number, number];
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
};

/** "10:00 AM - 9:00 PM daily" / "11:00 AM - 8:00 PM, closed Mondays and Tuesdays". */
export function formatOpeningHours(h: OpeningHours) {
  const window = `${clock(h.open)} - ${clock(h.close)}`;
  if (!h.closedDays.length) return `${window} daily`;
  const names = [...h.closedDays].sort((a, b) => a - b).map((d) => `${WEEKDAYS[d]}s`);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${window}, closed ${list}`;
}

// ───────────────────────── event deposits (Q24) ─────────────────────────

/** Highest event deposit a place can ask online (₱100,000). */
export const MAX_EVENT_DEPOSIT: Centavos = 10_000_000;

/** An accepted event's deposit: 0 (nothing paid online) or whole centavos up to the maximum. */
export const eventDepositValid = (amount: number) => Number.isInteger(amount) && amount >= 0 && amount <= MAX_EVENT_DEPOSIT;
