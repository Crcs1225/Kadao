/**
 * The plain names of what can be paid online (no database, no imports), shared by the gateway, sales and
 * `lib/payables.ts`. A new kind of payment adds its names here and its behaviour in `payables.ts`.
 */
export const PAYABLE_NAMES = {
  booking: { refunded: "Ride fee refunded", sales: null },
  stay: { refunded: "Stay deposit refunded", sales: "stays" },
  restaurantOrder: { refunded: "Restaurant order refunded", sales: "orders" },
  event: { refunded: "Event deposit refunded", sales: "events" },
  guide: { refunded: "Guide fee refunded", sales: "guides" },
} as const;

export type PayableKind = keyof typeof PAYABLE_NAMES;
