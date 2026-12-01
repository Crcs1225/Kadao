import type { Centavos } from "./money";
import { pesos } from "./money";

/** A tenant is a municipality. Every record belongs to one. */
export interface TenantConfig {
  id: string;
  name: string;
  timezone: string;
  queue: {
    /** Seconds a driver has to accept an offer. */
    acceptWindowSeconds: number;
    /** Declines per day that keep the driver's place in line. Agreed with TODA. */
    freeSkipsPerDay: number;
    /** Minutes an assigned driver is expected to need to reach the pickup. */
    pickupTravelMinutes: number;
    /** Extra minutes the tourist waits before they may rebook or cancel. */
    pickupGraceMinutes: number;
    /** Offers in a row left unanswered (no accept, no decline) before the driver is checked out. */
    missedOffersBeforeCheckout: number;
  };
  fees: {
    /** Flat booking fee added to the TODA fare, paid online. */
    bookingFee: Centavos;
    /** Part of the booking fee paid out to the driver. */
    driverShareOfBookingFee: Centavos;
    /** Platform fee on tour / arkila bookings. */
    tourServiceFee: Centavos;
    /** Deposit on advance bookings, 0-100. */
    depositPercent: number;
  };
  tours: {
    /** Local time, "HH:mm". */
    cutoffTime: string;
    overtimePerHour: Centavos;
  };
}

/** Queue settings added after the first versions were saved: stored versions without them use these. */
export const QUEUE_DEFAULTS = { pickupTravelMinutes: 15, pickupGraceMinutes: 10, missedOffersBeforeCheckout: 3 } as const;

/** Example values from the business plan. Real values come from TODA and LGU approval. */
export const BOLINAO_PILOT: TenantConfig = {
  id: "bolinao",
  name: "Bolinao, Pangasinan",
  timezone: "Asia/Manila",
  queue: { acceptWindowSeconds: 30, freeSkipsPerDay: 3, pickupTravelMinutes: 15, pickupGraceMinutes: 10, missedOffersBeforeCheckout: 3 },
  fees: {
    bookingFee: pesos(10),
    driverShareOfBookingFee: pesos(5),
    tourServiceFee: pesos(100),
    depositPercent: 30,
  },
  tours: { cutoffTime: "17:00", overtimePerHour: pesos(100) },
};
