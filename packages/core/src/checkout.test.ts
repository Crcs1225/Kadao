import { describe, expect, it } from "vitest";

import { CheckoutInputError, quoteRestaurantOrder, quoteStay, splitCheckout } from "./checkout";
import { pesos } from "./money";

describe("checkout amounts", () => {
  it("stay: 30% deposit and the booking fee now, the rest at check-in", () => {
    const q = quoteStay({ nightlyRate: pesos(1500), nights: 2, depositPercent: 30, bookingFee: pesos(10) });
    expect(q).toEqual({ nights: 2, stayTotal: pesos(3000), deposit: pesos(900), bookingFee: pesos(10), dueNow: pesos(910), dueAtCheckIn: pesos(2100) });
    expect(quoteStay({ nightlyRate: 33333, nights: 1, depositPercent: 30, bookingFee: 0 }).deposit).toBe(10000);
    expect(() => quoteStay({ nightlyRate: pesos(1500), nights: 0, depositPercent: 30, bookingFee: 0 })).toThrow(CheckoutInputError);
  });

  it("TC-P2-13-01 restaurant order: Σ(price × qty) + booking fee", () => {
    expect(quoteRestaurantOrder([{ price: pesos(280), qty: 2 }, { price: pesos(60), qty: 3 }], pesos(10))).toEqual({ itemsTotal: pesos(740), deliveryFee: 0, bookingFee: pesos(10), total: pesos(750) });
    expect(quoteRestaurantOrder([{ price: pesos(280), qty: 1 }], pesos(10), pesos(50)).total).toBe(pesos(340));
    expect(() => quoteRestaurantOrder([], pesos(10))).toThrow(CheckoutInputError);
    expect(() => quoteRestaurantOrder([{ price: pesos(280), qty: 0 }], pesos(10))).toThrow(CheckoutInputError);
    expect(() => quoteRestaurantOrder([{ price: pesos(280), qty: 1.5 }], pesos(10))).toThrow(CheckoutInputError);
  });

  it("TC-P2-13-07 credit pays at most Kadao's fee, never the business share", () => {
    expect(splitCheckout({ businessShare: pesos(740), kadaoFee: pesos(10), credit: pesos(500) })).toEqual({ creditApplied: pesos(10), charged: pesos(740) });
    expect(splitCheckout({ businessShare: pesos(740), kadaoFee: pesos(10), credit: pesos(4) })).toEqual({ creditApplied: pesos(4), charged: pesos(746) });
    expect(splitCheckout({ businessShare: pesos(900), kadaoFee: pesos(10), credit: 0 })).toEqual({ creditApplied: 0, charged: pesos(910) });
  });
});
