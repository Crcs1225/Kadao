export type BookingKind = "ride" | "tour" | "guide" | "resort";

export type BookingStatus =
  | "pending_payment"
  | "offering"
  | "accepted"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show";

/** Features deliberately left out of the pilot MVP; enable per tenant once a phase gate is passed. Guides were pulled into the demo early (P2-01, P2-02). */
export interface FeatureFlags {
  guides: boolean;
  advanceBookings: boolean;
  motorbikeDrivers: boolean;
  nearestDriverFallback: boolean;
  automaticOvertimeBilling: boolean;
}

export const PILOT_FLAGS: FeatureFlags = {
  guides: true,
  advanceBookings: false,
  motorbikeDrivers: false,
  nearestDriverFallback: false,
  automaticOvertimeBilling: false,
};
