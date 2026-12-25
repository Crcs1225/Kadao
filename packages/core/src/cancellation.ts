/**
 * When plans change, for every kind of booking: who may cancel, until when, and what happens to the money. The server
 * enforces these rules, both apps show the buttons by them, and the refund page prints `CANCELLATION`. Change a rule
 * here and everything follows.
 */

export const BOOKING_SERVICES = ["ride", "stay", "order", "event", "guide"] as const;
export type BookingService = (typeof BOOKING_SERVICES)[number];

/** What customers read (the refund page), one entry per service, in the order the page shows them. */
export const CANCELLATION: Record<BookingService, { title: string; rules: string[] }> = {
  ride: {
    title: "Private rides (including half-day and whole-day)",
    rules: [
      "You pay the whole ride online. Before a driver accepts, cancel any time and get everything back.",
      "After a driver accepts, cancelling is free until 24 hours before pickup. Later than that, the driver keeps 50% of the fare for the time they kept free and Kadao keeps its fee; the rest comes back to you. The exact amounts are shown before you confirm.",
      "If no driver accepts in time, or your driver is late and you choose to cancel, you get everything back.",
      "If you are not at the pickup (no-show), the ride is not refunded and the driver is paid.",
    ],
  },
  stay: {
    title: "Stays",
    rules: [
      "Before you pay the deposit, you can withdraw a request or cancel at no cost. A request the place does not answer within a day closes by itself.",
      "After the deposit is paid, the payment is held until your stay is completed. To cancel, ask for a refund from My stays with your reason. Kadao checks with the place and decides; if approved, the stay is cancelled and the deposit and booking fee go back to how you paid.",
      "If the place cancels a confirmed stay, everything you paid online goes back to how you paid, including Kadao's fee.",
    ],
  },
  order: {
    title: "Restaurant pre-orders",
    rules: [
      "Cancel any time before the kitchen starts cooking: full refund to how you paid.",
      "If the restaurant declines, does not answer in time, or cancels after accepting: full refund.",
      "Once cooking starts, the order can no longer be cancelled and stays paid even if you do not come.",
      "If an order is never prepared, it is refunded in full automatically the next day.",
    ],
  },
  event: {
    title: "Event places",
    rules: [
      "Event inquiries are free; the place sends its own terms if it accepts.",
      "Before you pay the deposit, you can cancel at no cost. After paying, ask the place: if it cancels, the deposit and Kadao's fee go back to you in full.",
    ],
  },
  guide: {
    title: "Local guides",
    rules: [
      "You pay the guide's price in cash on the day. Once the guide accepts, you pay Kadao's booking fee online within the time shown, or the tour is cancelled.",
      "Cancel in the app until the tour starts. Cancel 24 hours or more before it and Kadao's fee comes back; later, the fee is not refunded and goes to the guide for the day they kept free.",
      "A request the guide does not answer within a day closes by itself. A guide who cannot make it cancels in the app, tells you why, and Kadao's fee comes back.",
    ],
  },
};

const before = (day: string, today: string) => day >= today;

/** A guided tour cancelled by the tourist at least this long before it starts gets Kadao's fee back. */
export const GUIDE_FEE_BACK_MS = 24 * 60 * 60 * 1000;
export const guideFeeComesBack = (startsAt: number, now: number) => startsAt - now >= GUIDE_FEE_BACK_MS;

/** May the customer cancel (or withdraw) it now? The same answer on the server and in both apps. */
export const customerMayCancel = {
  stay: (s: { status: string; checkIn: string; completed: boolean; paid: boolean; pickupBooked: boolean }, today: string) =>
    (s.status === "requested" || s.status === "confirmed") && !s.completed && !s.paid && !s.pickupBooked && before(s.checkIn, today),
  /** Paid orders until cooking starts (an unpaid one can always be dropped). */
  order: (o: { status: string }) => o.status === "requested" || o.status === "confirmed" || o.status === "preparing",
  event: (e: { status: string; paid: boolean; completed: boolean }) => (e.status === "requested" || e.status === "accepted") && !e.paid && !e.completed,
  /** Until the tour starts (a request: until its day ends). */
  guide: (b: { status: string; date: string; startsAt: number }, now: number, today: string) =>
    (b.status === "requested" && before(b.date, today)) || (b.status === "accepted" && b.startsAt > now),
};

/** May the guide or place cancel it now (with a reason; the customer gets back everything paid online)? */
export const partnerMayCancel = {
  /** Until the check-in day ends; a stay whose deposit was never paid also later, so a guest who did not come does not keep the room. */
  stay: (s: { status: string; checkIn: string; completed: boolean; depositMissing: boolean }, today: string) =>
    s.status === "confirmed" && !s.completed && (s.depositMissing || before(s.checkIn, today)),
  order: (o: { status: string; paid: boolean }) => o.paid && ["confirmed", "preparing", "cooking", "ready", "out_for_delivery"].includes(o.status),
  event: (e: { status: string; completed: boolean }) => e.status === "accepted" && !e.completed,
  guide: (b: { status: string; startsAt: number; checkedInAt?: number }, now: number) => b.status === "accepted" && b.checkedInAt === undefined && b.startsAt > now,
};
