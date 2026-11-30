import type { Centavos } from "./money";

/**
 * Checkout amounts for the booking types that pay a business through the payment gateway (stays
 * and restaurant pre-orders). The gateway splits each payment: the business share goes to the
 * business's sub-account, Kadao's fee to Kadao. Kadao credit can pay only Kadao's fee.
 * See "Money flow" in docs/roadmap/phase-2-expand-bolinao.md.
 */

export class CheckoutInputError extends Error {
  constructor(readonly field: string) {
    super(`Invalid ${field}`);
  }
}

export interface StayQuote {
  nights: number;
  stayTotal: Centavos;
  /** Paid online to secure the stay; goes to the business. */
  deposit: Centavos;
  /** Kadao's booking fee, paid online. */
  bookingFee: Centavos;
  /** deposit + bookingFee. */
  dueNow: Centavos;
  /** stayTotal − deposit, paid at check-in. */
  dueAtCheckIn: Centavos;
}

/** P2-04: deposit online (a percentage of the stay), the rest at check-in. */
export function quoteStay(input: { nightlyRate: Centavos; nights: number; depositPercent: number; bookingFee: Centavos }): StayQuote {
  const { nightlyRate, nights, depositPercent, bookingFee } = input;
  if (!Number.isInteger(nightlyRate) || nightlyRate <= 0) throw new CheckoutInputError("nightlyRate");
  if (!Number.isInteger(nights) || nights < 1 || nights > 30) throw new CheckoutInputError("nights");
  if (!Number.isFinite(depositPercent) || depositPercent < 0 || depositPercent > 100) throw new CheckoutInputError("depositPercent");
  return quoteStayTotal({ stayTotal: nightlyRate * nights, nights, depositPercent, bookingFee });
}

/** Same as quoteStay, from a stay total already priced (for example after a place's promo). */
export function quoteStayTotal(input: { stayTotal: Centavos; nights: number; depositPercent: number; bookingFee: Centavos }): StayQuote {
  const { stayTotal, nights, depositPercent, bookingFee } = input;
  if (!Number.isInteger(stayTotal) || stayTotal <= 0) throw new CheckoutInputError("stayTotal");
  if (!Number.isInteger(nights) || nights < 1 || nights > 30) throw new CheckoutInputError("nights");
  if (!Number.isFinite(depositPercent) || depositPercent < 0 || depositPercent > 100) throw new CheckoutInputError("depositPercent");
  const deposit = Math.round((stayTotal * depositPercent) / 100);
  return { nights, stayTotal, deposit, bookingFee, dueNow: deposit + bookingFee, dueAtCheckIn: stayTotal - deposit };
}

export interface OrderLine {
  price: Centavos;
  qty: number;
}

export const MAX_ORDER_LINES = 30;
export const MAX_LINE_QTY = 50;

export interface OrderQuote {
  itemsTotal: Centavos;
  /** The restaurant's own delivery fee (0 for dine-in and pickup); goes to the restaurant. */
  deliveryFee: Centavos;
  bookingFee: Centavos;
  total: Centavos;
}

/** P2-13: the whole order (plus the restaurant's delivery fee, if delivered) and Kadao's flat booking fee, paid online. */
export function quoteRestaurantOrder(lines: readonly OrderLine[], bookingFee: Centavos, deliveryFee: Centavos = 0): OrderQuote {
  if (!Number.isInteger(deliveryFee) || deliveryFee < 0) throw new CheckoutInputError("deliveryFee");
  if (lines.length === 0 || lines.length > MAX_ORDER_LINES) throw new CheckoutInputError("items");
  let itemsTotal = 0;
  for (const l of lines) {
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_LINE_QTY) throw new CheckoutInputError("qty");
    if (!Number.isInteger(l.price) || l.price <= 0) throw new CheckoutInputError("price");
    itemsTotal += l.price * l.qty;
  }
  return { itemsTotal, deliveryFee, bookingFee, total: itemsTotal + deliveryFee + bookingFee };
}

/**
 * Split one checkout: credit covers at most Kadao's fee (never the business's share, which must
 * come from the customer's own payment through the gateway).
 */
export function splitCheckout(input: { businessShare: Centavos; kadaoFee: Centavos; credit: Centavos }) {
  const creditApplied = Math.max(0, Math.min(input.credit, input.kadaoFee));
  return { creditApplied, charged: input.businessShare + input.kadaoFee - creditApplied };
}
