import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const launchService = v.union(v.literal("rides"), v.literal("stays"), v.literal("restaurants"), v.literal("guides"), v.literal("tours"));
/** The guide or place cancelled after accepting, or never answered (core requests.ts `Closed`). */
const closed = v.object({ by: v.union(v.literal("partner"), v.literal("no_answer"), v.literal("no_payment")), reason: v.optional(v.string()) });

export const serviceAvailability = v.object({ rides: v.boolean(), stays: v.boolean(), restaurants: v.boolean(), guides: v.boolean(), tours: v.boolean() });
export const spotCategory = v.union(v.literal("beach"), v.literal("falls"), v.literal("landmark"), v.literal("cave"), v.literal("town"));
export const chatSubject = v.union(
  v.object({ kind: v.literal("stay"), id: v.id("resortBookings") }),
  v.object({ kind: v.literal("order"), id: v.id("restaurantOrders") }),
  v.object({ kind: v.literal("event"), id: v.id("restaurantEvents") }),
);
export const chatReaction = v.union(v.literal("👍"), v.literal("❤️"), v.literal("🙏"));
export const chatAttachment = v.object({
  id: v.id("_storage"),
  type: v.union(v.literal("photo"), v.literal("voice")),
});
export const mediaPurpose = v.union(
  v.literal("profile_photo"), v.literal("restaurant_photo"), v.literal("resort_permit"),
  v.literal("restaurant_claim"), v.literal("payment_proof"), v.literal("payment_qr"), v.literal("partner_paper"),
  v.literal("restaurant_permit"), v.literal("trust_paper"), v.literal("blog_cover"), v.literal("blog_image"),
  v.literal("listing_photo"), v.literal("bug_report"),
);
export const bugSeverity = v.union(v.literal("blocked"), v.literal("annoying"), v.literal("small"));
export const bugStatus = v.union(v.literal("new"), v.literal("checking"), v.literal("fixed"), v.literal("wont_fix"));
export const travelInterest = v.union(
  spotCategory,
  v.literal("festivals"), v.literal("food"), v.literal("markets"), v.literal("museums"),
  v.literal("heritage"), v.literal("hiking"), v.literal("island_hopping"), v.literal("snorkeling"),
  v.literal("surfing"), v.literal("wildlife"), v.literal("road_trips"), v.literal("nightlife"),
  v.literal("wellness"), v.literal("family"), v.literal("arts"),
);

/**
 * Every table carries `tenantId` (a municipality). Money is integer centavos (v.number()).
 * Dates that are tenant-local calendar days are "YYYY-MM-DD" strings; instants are ms since epoch.
 */

export const role = v.union(
  v.literal("tourist"),
  v.literal("driver"),
  v.literal("guide"),
  v.literal("resort"),
  v.literal("restaurant"),
  v.literal("toda_dispatcher"),
  v.literal("admin"),
  v.literal("super_admin"),
  v.literal("lgu_viewer"),
  v.literal("accountant"),
);

export const rotation = v.union(v.literal("ride"), v.literal("tour"), v.literal("advance"));

export const bookingKind = v.union(v.literal("ride"), v.literal("tour"));

export const bookingStatus = v.union(
  v.literal("pending_payment"),
  v.literal("offering"),
  v.literal("accepted"),
  v.literal("in_progress"),
  v.literal("completed"),
  v.literal("cancelled"),
  v.literal("no_show"),
);

export const tenantSettings = v.object({
  queue: v.object({
    acceptWindowSeconds: v.number(),
    freeSkipsPerDay: v.number(),
    // Added 2026-12-01; older versions use OPS_DEFAULTS (packages/core tenant.ts).
    pickupTravelMinutes: v.optional(v.number()),
    pickupGraceMinutes: v.optional(v.number()),
    missedOffersBeforeCheckout: v.optional(v.number()),
    maxOfferRounds: v.optional(v.number()),
    dispatchWaitMinutes: v.optional(v.number()),
    noShowWaitMinutes: v.optional(v.number()),
    payWithinMinutes: v.optional(v.number()),
    maxUnpaidBookings: v.optional(v.number()),
    returnGapMinutes: v.optional(v.number()),
    driverAlertStrikes: v.optional(v.number()),
    driverAlertDays: v.optional(v.number()),
    advanceAcceptMinutes: v.optional(v.number()),
    freeCancelHours: v.optional(v.number()),
    lateCancelPercent: v.optional(v.number()),
  }),
  /** Kadao fees as first saved with the settings; approved fee schedules (feeSchedules) take precedence. */
  fees: v.object({
    bookingFee: v.number(),
    driverShareOfBookingFee: v.number(),
    tourServiceFee: v.number(),
    depositPercent: v.number(),
    restaurantOrderFee: v.optional(v.number()),
    eventFee: v.optional(v.number()),
    stayFee: v.optional(v.number()),
    guideFee: v.optional(v.number()),
    stayFeeBps: v.optional(v.number()),
    restaurantOrderFeeBps: v.optional(v.number()),
    eventFeeBps: v.optional(v.number()),
    guideFeeBps: v.optional(v.number()),
    rideCommissionBps: v.optional(v.number()),
    gatewayFeeBps: v.optional(v.number()),
    gatewayFixedFee: v.optional(v.number()),
  }),
  tours: v.object({ cutoffTime: v.string(), overtimePerHour: v.number() }),
  restaurants: v.optional(v.object({
    orderLeadMinutes: v.optional(v.number()),
    orderMaxDaysAhead: v.optional(v.number()),
    respondMinutes: v.optional(v.number()),
    payCutoffMinutes: v.optional(v.number()),
    settleAfterHours: v.optional(v.number()),
    cookWindowMinutes: v.optional(v.number()),
    noShowGraceMinutes: v.optional(v.number()),
    eventMaxDaysAhead: v.optional(v.number()),
    eventSettleDays: v.optional(v.number()),
    claimWindowHours: v.optional(v.number()),
    claimAnswerHours: v.optional(v.number()),
    claimEscalateHours: v.optional(v.number()),
    inPersonConfirmHours: v.optional(v.number()),
  })),
  stays: v.optional(v.object({ settleDays: v.optional(v.number()), payWithinHours: v.optional(v.number()) })),
  partners: v.optional(v.object({ alertStrikes: v.optional(v.number()), alertDays: v.optional(v.number()) })),
  guides: v.optional(v.object({ bookAheadDays: v.optional(v.number()), maxGroup: v.optional(v.number()), payWithinHours: v.optional(v.number()), lateCancelGuidePercent: v.optional(v.number()) })),
  refunds: v.optional(v.object({ cashOutsBeforeFlag: v.optional(v.number()) })),
});

/** Kadao's own fees, per service (centavos). */
export const feeValues = v.object({
  bookingFee: v.number(),
  driverShareOfBookingFee: v.number(),
  tourServiceFee: v.number(),
  restaurantOrderFee: v.number(),
  eventFee: v.number(),
  stayFee: v.number(),
  /** Added 2026-12-08: schedules published before have none (OPS_DEFAULTS.fees). Basis points and centavos. */
  rideCommissionBps: v.optional(v.number()),
  /** Added 2026-12-11: the guide fee and the percent fees. */
  guideFee: v.optional(v.number()),
  stayFeeBps: v.optional(v.number()),
  restaurantOrderFeeBps: v.optional(v.number()),
  eventFeeBps: v.optional(v.number()),
  guideFeeBps: v.optional(v.number()),
  gatewayFeeBps: v.optional(v.number()),
  gatewayFixedFee: v.optional(v.number()),
});

const money = v.number();
const timePackage = v.object({ price: money, hours: v.number(), includedKm: v.number() });
const vehicleRates = v.object({
  enabled: v.boolean(), seats: v.number(), baseFare: money, baseKm: v.number(), perKm: money, minimumFare: money,
  waitingFreeMinutes: v.number(), waitingPerHour: money, halfDay: timePackage, wholeDay: timePackage, overtimePerHour: money, extraKm: money,
});
/** Kadao's ride prices (private charters, 2026-12-07); see RateCard in packages/core charter.ts. */
export const rateCard = v.object({
  roadFactor: v.number(), minLeadMinutes: v.number(), bookAheadDays: v.number(),
  vehicles: v.object({ tricycle: vehicleRates, motorcycle: vehicleRates, car: vehicleRates }),
});
export const vehicleType = v.union(v.literal("tricycle"), v.literal("motorcycle"), v.literal("car"), v.literal("boat"));
/** The vehicles of a private ride; a boat trip has its own fixed offers. */
export const landVehicle = v.union(v.literal("tricycle"), v.literal("motorcycle"), v.literal("car"));
export const tripType = v.union(v.literal("one_way"), v.literal("two_way"), v.literal("half_day"), v.literal("whole_day"));
/** What a booking chat belongs to: a ride, a stay, a restaurant order or an event inquiry. */
export const chatThread = v.union(
  v.object({ kind: v.literal("ride"), id: v.id("bookings") }),
  v.object({ kind: v.literal("stay"), id: v.id("resortBookings") }),
  v.object({ kind: v.literal("order"), id: v.id("restaurantOrders") }),
  v.object({ kind: v.literal("event"), id: v.id("restaurantEvents") }),
);

export const charterDetails = v.object({
  vehicle: vehicleType,
  tripType,
  rateVersion: v.number(),
  /** Road km priced (one and two-way); 0 for half and whole day. */
  km: v.number(),
  hours: v.optional(v.number()),
  includedKm: v.optional(v.number()),
  waitingFreeMinutes: v.optional(v.number()),
  waitingPerHour: v.optional(v.number()),
  overtimePerHour: v.optional(v.number()),
  extraKm: v.optional(v.number()),
  /** Two-way: when the driver brings the tourist back. */
  returnAt: v.optional(v.number()),
});

/** A wallet customers send manual payments to. */
export const qrAccount = v.object({ qrId: v.id("_storage"), accountName: v.string(), accountNumber: v.string() });

/** What a manual payment pays for. */
export const manualPaymentSubject = v.union(
  v.object({ kind: v.literal("booking"), id: v.id("bookings") }),
  v.object({ kind: v.literal("stay"), id: v.id("resortBookings") }),
  v.object({ kind: v.literal("restaurantOrder"), id: v.id("restaurantOrders") }),
  v.object({ kind: v.literal("event"), id: v.id("restaurantEvents") }),
  v.object({ kind: v.literal("guide"), id: v.id("guideBookings") }),
);

/** Kinds of partner people can apply to be (PARTNER_KINDS in core). */
export const partnerKind = v.union(v.literal("driver"), v.literal("guide"), v.literal("resort"), v.literal("restaurant"));

export default defineSchema({
  /** Convex Auth user ids. App data lives in `profiles` (linked by `userId`). */
  users: defineTable({}),

  tenants: defineTable({
    slug: v.string(),
    name: v.string(),
    timezone: v.string(),
    featuredStayIds: v.optional(v.array(v.id("resorts"))),
    services: v.optional(serviceAvailability),
    emergencyNumbers: v.array(v.object({ label: v.string(), number: v.string(), verified: v.boolean() })),
    /** Manual payments (decided 2026-12-07): Kadao's own GCash and Maya QR codes, set by the Super Admin. */
    qrPayments: v.optional(v.object({ gcash: v.optional(qrAccount), maya: v.optional(qrAccount) })),
  }).index("by_slug", ["slug"]),

  /** Versioned tenant settings. Approved versions are never edited; create a new one. */
  settingsVersions: defineTable({
    tenantId: v.id("tenants"),
    version: v.number(),
    effectiveFrom: v.string(),
    approvalRef: v.union(v.string(), v.null()),
    settings: tenantSettings,
  }).index("by_tenantId_and_version", ["tenantId", "version"]),

  destinations: defineTable({
    tenantId: v.id("tenants"),
    slug: v.string(),
    name: v.string(),
    tagline: v.string(),
    description: v.string(),
    category: spotCategory,
    /** Key of a photo bundled in the mobile app (apps/mobile/assets/spots). */
    photoKey: v.string(),
    rating: v.number(),
    reviewCount: v.number(),
    entryFee: v.union(v.number(), v.null()),
    openHours: v.string(),
    featured: v.boolean(),
    lat: v.number(),
    lng: v.number(),
    /**
     * Labelled for boats (decided 2026-12-13) when all are set: the fixed boat price (centavos) and the landing the boat
     * leaves from. See boatOffer in packages/core charter.ts.
     */
    boatFare: v.optional(v.union(v.number(), v.null())),
    boatLanding: v.optional(v.string()),
    boatLandingLat: v.optional(v.number()),
    boatLandingLng: v.optional(v.number()),
  }).index("by_tenantId_and_slug", ["tenantId", "slug"]),

  /**
   * A delivery rider's live position, one row per order while it is on its way. Kept apart from the
   * order so a GPS ping re-runs only the screens that draw the map, not every order list.
   */
  liveRiderLocations: defineTable({
    orderId: v.id("restaurantOrders"),
    lat: v.number(),
    lng: v.number(),
    at: v.number(),
  }).index("by_orderId", ["orderId"]).index("by_at", ["at"]),

  liveTripLocations: defineTable({
    bookingId: v.id("bookings"),
    driverId: v.id("drivers"),
    lat: v.number(),
    lng: v.number(),
    sessionId: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_bookingId", ["bookingId"]).index("by_updatedAt", ["updatedAt"]),

  /** The passenger's live position during an active ride, so the driver can find them (deleted after 15 minutes idle). */
  liveTouristLocations: defineTable({
    bookingId: v.id("bookings"),
    profileId: v.id("profiles"),
    lat: v.number(),
    lng: v.number(),
    sessionId: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_bookingId", ["bookingId"]).index("by_updatedAt", ["updatedAt"]),

  rideCatalogPlaces: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    category: v.union(v.literal("restaurant"), v.literal("hotel"), v.literal("resort"), v.literal("transient"), v.literal("landmark")),
    location: v.optional(v.object({ lat: v.number(), lng: v.number() })),
  }).index("by_tenantId", ["tenantId"]),

  /** Legacy TODA fare tables (before private charters, 2026-12-07). Kept for older bookings and tests; nothing edits them now. */
  fareTables: defineTable({
    tenantId: v.id("tenants"),
    version: v.number(),
    effectiveFrom: v.string(),
    revision: v.optional(v.number()),
    lguApprovalRef: v.union(v.string(), v.null()),
    entries: v.array(v.object({ destinationSlug: v.string(), destinationName: v.string(), fare: v.number() })),
    routes: v.optional(v.array(v.object({ from: v.string(), to: v.string(), fare: v.number() }))),
    /** The LGU account that approved it in the app (older tables: a reference typed by an admin). */
    approvedBy: v.optional(v.id("profiles")),
    approvedAt: v.optional(v.number()),
    /** The LGU sent the draft back with this note; editing the draft clears it. */
    lguNote: v.optional(v.string()),
  }).index("by_tenantId_and_version", ["tenantId", "version"])
    .index("by_tenantId_and_approval_and_version", ["tenantId", "lguApprovalRef", "version"]),

  /**
   * Kadao's fees per service (decided 2026-12-01): the super admin drafts a version, an LGU account
   * approves it, and from its effective date it replaces the fees saved with the settings.
   */
  pricingChangeRequests: defineTable({
    tenantId: v.id("tenants"),
    actorId: v.id("profiles"),
    kind: v.union(v.literal("fare"), v.literal("fee")),
    version: v.number(),
    revision: v.optional(v.number()),
    note: v.string(),
  }).index("by_tenantId", ["tenantId"]),

  /** A partner cancelled an accepted booking or left a request unanswered (lib/reliability.ts). */
  partnerStrikes: defineTable({
    tenantId: v.id("tenants"),
    partner: v.union(v.object({ kind: v.literal("resort"), id: v.id("resorts") }), v.object({ kind: v.literal("restaurant"), id: v.id("restaurants") }), v.object({ kind: v.literal("guide"), id: v.id("guides") })),
    type: v.union(v.literal("cancelled"), v.literal("no_answer"), v.literal("not_fulfilled")),
    /** What was let down, as "<table>:<id>". */
    booking: v.string(),
    occurredAt: v.number(),
    /** An admin found a good reason (a storm, an LGU closure): it no longer counts (decided 2026-12-11). */
    excused: v.optional(v.object({ by: v.id("profiles"), at: v.number(), reason: v.string() })),
  }).index("by_partnerId_and_occurredAt", ["partner.id", "occurredAt"]),

  feeSchedules: defineTable({
    tenantId: v.id("tenants"),
    version: v.number(),
    effectiveFrom: v.string(),
    fees: feeValues,
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    reason: v.string(),
    proposedBy: v.id("profiles"),
    decidedBy: v.optional(v.id("profiles")),
    decidedAt: v.optional(v.number()),
    /** LGU resolution number given when approving, or the reason when sending it back. */
    note: v.optional(v.string()),
  }).index("by_tenantId_and_version", ["tenantId", "version"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_tenantId_and_status_and_effectiveFrom_and_version", ["tenantId", "status", "effectiveFrom", "version"]),

  /** App user profile. `username` links it to a Convex Auth account on first sign-in (me.ensureProfile). */
  profiles: defineTable({
    tenantId: v.id("tenants"),
    userId: v.union(v.id("users"), v.null()),
    /** Assigned only by a trusted migration, never from a client-supplied identity. */
    clerkTokenIdentifier: v.optional(v.string()),
    username: v.string(),
    name: v.string(),
    phone: v.union(v.string(), v.null()),
    roles: v.array(role),
    activeRole: role,
    suspended: v.boolean(),
    uploadBudget: v.optional(v.object({ until: v.number(), requests: v.number(), bytes: v.number() })),
    favoriteDriverIds: v.optional(v.array(v.id("drivers"))),
    /** Optional personal details the person manages on their account page (shown only to them and to admins). */
    photoId: v.optional(v.id("_storage")),
    birthday: v.optional(v.string()),
    onboardingPending: v.optional(v.boolean()),
    travelInterests: v.optional(v.array(travelInterest)),
    address: v.optional(v.object({ street: v.string(), city: v.string(), province: v.string() })),
    emergencyContact: v.optional(v.object({ name: v.string(), relationship: v.string(), phone: v.string() })),
    /** Where notices are emailed when the sign-in is a username: confirmed with a code (email.ts). */
    alertEmail: v.optional(v.string()),
    alertEmailCheck: v.optional(v.object({ email: v.string(), code: v.string(), expiresAt: v.number(), tries: v.number(), since: v.number(), codes: v.number() })),
    /** Codes sent since `since`, so one account cannot mail many addresses. */
    alertEmailSent: v.optional(v.object({ since: v.number(), codes: v.number() })),
    /** Set when the person deleted their account: personal details were erased and the sign-in unlinked. */
    deletedAt: v.optional(v.number()),
    /** Kadao credit balance after the latest ledger entry (kept by appendCredit), for the staff balances list. */
    creditBalance: v.optional(v.number()),
    creditUpdatedAt: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .index("by_clerkTokenIdentifier", ["clerkTokenIdentifier"])
    .index("by_username", ["username"])
    .index("by_tenantId_and_phone", ["tenantId", "phone"])
    .index("by_tenantId_and_activeRole", ["tenantId", "activeRole"])
    .index("by_tenantId_and_creditBalance", ["tenantId", "creditBalance"])
    .index("by_tenantId", ["tenantId"]),

  /** Someone asking to work with Kadao (partners.ts). The answers follow the form of their kind (core partners.ts). */
  partnerApplications: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    kind: partnerKind,
    status: v.union(v.literal("submitted"), v.literal("approved"), v.literal("rejected"), v.literal("withdrawn")),
    values: v.record(v.string(), v.string()),
    /** Photos of papers: private, admins only. */
    files: v.array(v.object({ key: v.string(), fileId: v.id("_storage") })),
    /** Why it was declined. The applicant reads it. */
    note: v.optional(v.string()),
    /** An admin made the account and filled in the form. */
    byStaff: v.optional(v.boolean()),
    decidedBy: v.optional(v.id("profiles")),
    decidedAt: v.optional(v.number()),
  })
    .index("by_profileId", ["profileId"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_status_and_decidedAt", ["status", "decidedAt"])
    .index("by_tenantId", ["tenantId"]),

  drivers: defineTable({
    tenantId: v.id("tenants"),
    /** Rides this driver ended without the drop-off scan (dispatch.ts): warned from the 3rd. */
    missedDropOffScans: v.optional(v.number()),
    /** Kadao Trusted (G-08): the day its approved extra papers stop covering (lib/trust.ts). Missing = not Trusted. */
    trustedUntil: v.optional(v.string()),
    profileId: v.id("profiles"),
    /** Legacy: TODA member number of drivers registered before 2026-12-07. No longer read or written. */
    todaMemberNo: v.optional(v.string()),
    /** Independent drivers under contract with Kadao (2026-12-07): driver's license and vehicle papers (OR/CR). */
    licenseNo: v.optional(v.string()),
    registrationNo: v.optional(v.string()),
    seats: v.optional(v.number()),
    /** When the driver accepted the private-charter terms (no other passengers on a booked ride). */
    termsAcceptedAt: v.optional(v.number()),
    plate: v.string(),
    vehicle: v.union(v.literal("tricycle"), v.literal("motorbike"), v.literal("car"), v.literal("boat")),
    vehicleDescription: v.string(),
    rating: v.number(),
    tripCount: v.number(),
    yearsActive: v.number(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.literal("suspended")),
    hasSmartphone: v.boolean(),
    photoId: v.optional(v.id("_storage")),
    demoPortrait: v.optional(v.boolean()),
    /** Offers in a row the driver left unanswered; reset by any answer or a check-in. Missing = 0. */
    missedOffers: v.optional(v.number()),
    dutyStartedAt: v.optional(v.number()),
    terminalCodeAttempts: v.optional(v.object({ failures: v.number(), until: v.number() })),
    /** Number of tourist ratings behind `rating` (D-12). Missing = only the seeded sample value. */
    ratingCount: v.optional(v.number()),
    /** When the driver last accepted a booked charter (who is asked first, lib/dispatch.ts). */
    lastCharterAt: v.optional(v.number()),
    /** R-07: license and OR/CR expiry dates the admin recorded after checking the papers. */
    papers: v.optional(v.object({ licenseExpiresOn: v.string(), registrationExpiresOn: v.string(), checkedBy: v.id("profiles"), checkedAt: v.number() })),
    /** The last papers reminder sent ("<days>:<expiry date>"), so each one goes out once. */
    papersReminder: v.optional(v.string()),
    /** P1-16: where Kadao sends the driver's weekly pay (their own GCash, Maya or bank account). */
    payoutAccount: v.optional(v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() })),
    /** When the driver last changed the payout account: payouts wait 48 hours after a change. */
    payoutAccountChangedAt: v.optional(v.number()),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_tenantId_and_status_and_rating", ["tenantId", "status", "rating"])
    .index("by_profileId", ["profileId"]),

  terminals: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    code: v.string(),
    location: v.optional(v.object({ lat: v.number(), lng: v.number() })),
  }).index("by_tenantId", ["tenantId"]),

  /** One document per terminal × rotation. `line` is bounded by the drivers at one terminal (~20). */
  queues: defineTable({
    tenantId: v.id("tenants"),
    terminalId: v.id("terminals"),
    rotation,
    line: v.array(v.id("drivers")),
    skipsUsed: v.record(v.string(), v.number()),
    skipsDate: v.string(),
  }).index("by_terminalId_and_rotation", ["terminalId", "rotation"]),

  bookings: defineTable({
    tenantId: v.id("tenants"),
    touristId: v.id("profiles"),
    terminalId: v.id("terminals"),
    kind: bookingKind,
    status: bookingStatus,
    pickup: v.string(),
    pickupAt: v.optional(v.number()),
    dispatchScheduled: v.optional(v.boolean()),
    assignedAt: v.optional(v.number()),
    dispatchDeadline: v.optional(v.number()),
    noShowLocation: v.optional(v.object({ lat: v.number(), lng: v.number() })),
    destinationSlug: v.union(v.string(), v.null()),
    tourId: v.union(v.id("tours"), v.null()),
    quote: v.object({
      fare: v.number(),
      bookingFee: v.number(),
      deposit: v.number(),
      total: v.number(),
      driverShare: v.number(),
      platformShare: v.number(),
      fareTableVersion: v.number(),
      settingsVersion: v.number(),
      /** Private charter (2026-12-07): the fare is paid online with the fee and paid out to the driver. */
      prepaid: v.optional(v.boolean()),
    }),
    /** Private charter ride (2026-12-07): vehicle, trip type and what the price covers. */
    charter: v.optional(charterDetails),
    driverId: v.union(v.id("drivers"), v.null()),
    tripCode: v.string(),
    /** D-07: tour overtime proposed by the driver; counts only once the tourist confirms. */
    overtime: v.optional(
      v.object({
        minutesPastCutoff: v.number(),
        extraStop: v.union(v.string(), v.null()),
        amount: v.number(),
        status: v.union(v.literal("proposed"), v.literal("confirmed"), v.literal("declined")),
        proposedAt: v.number(),
      }),
    ),
    /**
     * Charter extras (2026-12-08): waiting on a two-way ride, overtime or extra km on a day tour, at the
     * booked rates. The driver asks; cash to the driver only once the tourist confirms this exact amount.
     */
    extras: v.optional(v.object({
      waitingMinutes: v.number(),
      overtimeMinutes: v.number(),
      extraKm: v.number(),
      amount: v.number(),
      status: v.union(v.literal("proposed"), v.literal("confirmed"), v.literal("declined")),
      proposedAt: v.number(),
    })),
    /** D-08: a pick-up requested by a resort for its confirmed guest. */
    requestedByResortId: v.optional(v.id("resorts")),
    /** Where the driver actually goes when it differs from the fare zone (e.g. the resort itself). */
    dropoffName: v.optional(v.string()),
    pickupPlace: v.optional(v.string()),
    pickupLocation: v.optional(v.object({ lat: v.number(), lng: v.number() })),
    dropoffLocation: v.optional(v.object({ lat: v.number(), lng: v.number() })),
    /** Wrong trip codes entered since the last lock (codes are short: guessing must be limited). */
    tripCodeFailures: v.optional(v.number()),
    /** No trip-code attempts are accepted until this time. */
    tripCodeLockedUntil: v.optional(v.number()),
    /** Hidden secret in the passenger's ride QR (rides from 2026-12-21): the driver app starts and ends the ride only with it. */
    qrSecret: v.optional(v.string()),
    /** The driver ended the ride without scanning the passenger's QR (the passenger had left): admins are told. */
    endedWithoutScan: v.optional(v.boolean()),
    /** An admin started the ride after calling the passenger, whose phone could not show the QR: no scan is expected at drop-off. */
    startedByAdmin: v.optional(v.boolean()),
    /** Two-way ride: the return leg points at its outbound ride (two linked rides, each with its own fee). */
    returnOf: v.optional(v.id("bookings")),
    /**
     * A trip given back to the rotation (its driver was taken off duty) starts its offer rounds
     * again: only offers in rounds after this one count. Missing = 0.
     */
    reofferAfterRound: v.optional(v.number()),
    /** Booked charter: a driver the tourist rode with before, asked first (decided 2026-12-08). */
    requestedDriverId: v.optional(v.id("drivers")),
    /** Booked charter: drivers the tourist asked not to drive this ride (the one free "another driver"). */
    notDriverIds: v.optional(v.array(v.id("drivers"))),
    /** When the driver said they are at the pickup (the tourist is alerted). */
    arrivedAt: v.optional(v.number()),
    /** The driver's GPS was at the pickup when they said so: the tourist cannot call them late any more. */
    arrivalVerified: v.optional(v.boolean()),
    /** The settlement that paid the driver's share of this booking fee (driverSettlements). */
    feeShareSettlementId: v.optional(v.id("driverSettlements")),
    /** The tourist cancelled a booked charter late (after the free time): what the driver and Kadao kept. */
    lateCancel: v.optional(v.object({ driverFee: v.number(), kadaoKeeps: v.number(), at: v.number() })),
    /** When the trip was completed or marked no-show: sets the driver's pay week (P1-16). */
    finishedAt: v.optional(v.number()),
  })
    .index("by_returnOf", ["returnOf"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_touristId", ["touristId"])
    .index("by_tenantId", ["tenantId"])
    .index("by_touristId_and_status", ["touristId", "status"])
    .index("by_driverId", ["driverId"])
    .index("by_driverId_and_status", ["driverId", "status"])
    .index("by_terminalId_and_status_and_pickupAt", ["terminalId", "status", "pickupAt"])
    .index("by_tripCode", ["tripCode"]),

  offers: defineTable({
    tenantId: v.id("tenants"),
    bookingId: v.id("bookings"),
    driverId: v.id("drivers"),
    rotation,
    round: v.number(),
    expiresAt: v.number(),
    response: v.union(v.literal("accepted"), v.literal("declined"), v.literal("expired"), v.null()),
    acceptedByDispatcherId: v.union(v.id("profiles"), v.null()),
    /** A booked charter offered to every fitting driver, not from the online rotation: passing it costs no place in it. */
    advance: v.optional(v.boolean()),
  })
    .index("by_bookingId", ["bookingId"])
    .index("by_bookingId_and_response", ["bookingId", "response"])
    .index("by_tenantId", ["tenantId"])
    .index("by_driverId_and_response", ["driverId", "response"])
    .index("by_driverId", ["driverId"]),

  tripEvents: defineTable({
    tenantId: v.id("tenants"),
    bookingId: v.id("bookings"),
    driverId: v.optional(v.id("drivers")),
    clientEventId: v.string(),
    type: v.union(
      v.literal("trip_started"),
      v.literal("stop_reached"),
      v.literal("overtime_requested"),
      v.literal("overtime_confirmed"),
      v.literal("trip_ended"),
      v.literal("sos_triggered"),
      /** P1-10: the driver (or the dispatcher for them) gave an accepted trip back. */
      v.literal("driver_cancelled"),
      /** P1-10: the driver did not reach the pickup in time and the tourist gave up on them. */
      v.literal("driver_late"),
    ),
    occurredAt: v.number(),
    minutes: v.union(v.number(), v.null()),
  })
    .index("by_clientEventId", ["clientEventId"])
    .index("by_tenantId_and_driverId_and_type_and_occurredAt", ["tenantId", "driverId", "type", "occurredAt"])
    .index("by_bookingId", ["bookingId"])
    .index("by_bookingId_and_type", ["bookingId", "type"]),

  tours: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    tag: v.union(v.string(), v.null()),
    durationHours: v.number(),
    stops: v.array(v.string()),
    price: v.number(),
    cutoffTime: v.string(),
    returnFee: v.number(),
    /**
     * Labelled for boats (decided 2026-12-13) when all are set: the fixed boat price (centavos) and the landing the boat
     * leaves from. See boatOffer in packages/core charter.ts.
     */
    boatFare: v.optional(v.union(v.number(), v.null())),
    boatLanding: v.optional(v.string()),
    boatLandingLat: v.optional(v.number()),
    boatLandingLng: v.optional(v.number()),
  }).index("by_tenantId", ["tenantId"]),

  resorts: defineTable({
    tenantId: v.id("tenants"),
    /** Kadao Trusted (G-08): the day its approved extra papers stop covering (lib/trust.ts). Missing = not Trusted. */
    trustedUntil: v.optional(v.string()),
    /** Kadao guests' stays the place never scanned in, which an admin completed instead (checkIns.ts). */
    missedCheckInScans: v.optional(v.number()),
    ownerId: v.union(v.id("profiles"), v.null()),
    name: v.string(),
    description: v.string(),
    stayType: v.optional(v.union(v.literal("resort"), v.literal("hotel"), v.literal("transient"))),
    gallery: v.optional(v.array(v.id("_storage"))),
    profilePhotoId: v.optional(v.id("_storage")),
    payoutAccount: v.optional(v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() })),
    /** Payouts paused by the admin (for example during a dispute), as for restaurants. */
    payoutsPaused: v.optional(v.object({ reason: v.string(), at: v.number(), by: v.id("profiles") })),
    /** When the owner last changed the payout account: payouts wait a while after a change. */
    payoutAccountChangedAt: v.optional(v.number()),
    demoMedia: v.optional(v.union(v.literal("patar-cottages"), v.literal("lighthouse-inn"), v.literal("falls-garden"), v.literal("cove-homestay"))),
    promos: v.optional(v.array(v.object({ id: v.string(), name: v.string(), percent: v.number(), flatAmount: v.optional(v.number()), roomId: v.optional(v.id("rooms")), from: v.string(), through: v.string() }))),
    rating: v.number(),
    ratingCount: v.number(),
    /** Public guest pickup point, entered by the resort owner. */
    location: v.optional(v.object({ lat: v.number(), lng: v.number() })),
    /** The place's own deposit for online bookings (0–100 %). Missing = the town default in settings. */
    depositPercent: v.optional(v.number()),
    /** Fare-table destination used for driver pick-ups to this resort (D-08). */
    fareDestinationSlug: v.optional(v.string()),
    /** Free listing (not a partner yet): the place's own socials. Tourists reach them through tracked links. */
    facebookUrl: v.optional(v.string()),
    instagramUrl: v.optional(v.string()),
    websiteUrl: v.optional(v.string()),
    contactPhone: v.optional(v.string()),
    /** Free listing: where Kadao emails tourists' inquiries (never shown on the public page). */
    businessEmail: v.optional(v.string()),
    permit: v.union(
      v.object({ status: v.union(v.literal("on_file"), v.literal("in_process")), expiresOn: v.union(v.string(), v.null()) }),
      v.null(),
    ),
    /** The permit file the admin accepted (P1-13 AC1). */
    permitFileId: v.optional(v.id("_storage")),
    /** A permit the owner uploaded, waiting for the admin (or rejected, with the admin's note). */
    permitUpload: v.optional(v.object({
      fileId: v.id("_storage"),
      expiresOn: v.string(),
      submittedAt: v.number(),
      status: v.union(v.literal("submitted"), v.literal("rejected")),
      note: v.optional(v.string()),
    })),
    /** The last permit notice sent ("<expiresOn>:<30|7|1|expired>"), so each is sent once. */
    permitNotice: v.optional(v.string()),
  }).index("by_tenantId", ["tenantId"]).index("by_tenantId_and_ownerId", ["tenantId", "ownerId"]).index("by_tenantId_and_trustedUntil", ["tenantId", "trustedUntil"])
    .searchIndex("search_name", { searchField: "name", filterFields: ["tenantId"] }),

  /** Nights the owner closed some units of a room (maintenance, private use): not bookable. */
  roomClosures: defineTable({
    tenantId: v.id("tenants"),
    resortId: v.id("resorts"),
    roomId: v.id("rooms"),
    /** First closed night and the day after the last one (like check-in and check-out). */
    from: v.string(),
    until: v.string(),
    units: v.number(),
    note: v.string(),
  }).index("by_roomId_and_until", ["roomId", "until"]),

  rooms: defineTable({
    tenantId: v.id("tenants"),
    resortId: v.id("resorts"),
    name: v.string(),
    nightlyRate: v.number(),
    capacity: v.number(),
    units: v.optional(v.number()),
    description: v.optional(v.string()),
    photos: v.optional(v.array(v.id("_storage"))),
  }).index("by_resortId", ["resortId"]),

  resortBookings: defineTable({
    tenantId: v.id("tenants"),
    resortId: v.id("resorts"),
    /** null for an inquiry about the resort in general. */
    roomId: v.union(v.id("rooms"), v.null()),
    touristId: v.optional(v.id("profiles")),
    manualGuest: v.optional(v.object({ name: v.string(), phone: v.string() })),
    contact: v.optional(v.object({ phone: v.optional(v.string()), facebook: v.optional(v.string()) })),
    checkIn: v.string(),
    checkOut: v.string(),
    guests: v.optional(v.number()),
    stayPrice: v.optional(v.object({ nightlyRate: v.number(), discount: v.number(), total: v.number(), promoName: v.union(v.string(), v.null()) })),
    promoId: v.optional(v.string()),
    message: v.optional(v.string()),
    /** The resort's answer to an inquiry, shown to the tourist. */
    reply: v.optional(v.string()),
    status: v.union(v.literal("requested"), v.literal("confirmed"), v.literal("declined"), v.literal("inquiry"), v.literal("cancelled")),
    completedAt: v.optional(v.number()),
    /** When the place scanned the guest's check-in QR (checkIns.ts): the proof the guest came. */
    checkedInAt: v.optional(v.number()),
    pickupBookingId: v.union(v.id("bookings"), v.null()),
    /** P2-04: set when the request is made (room stays): deposit + Kadao fee due online once confirmed. */
    stayQuote: v.optional(v.object({
      nights: v.number(), stayTotal: v.number(), deposit: v.number(), bookingFee: v.number(), dueNow: v.number(), dueAtCheckIn: v.number(),
    })),
    /** The gateway charge that paid the deposit and fee. */
    chargeId: v.optional(v.id("gatewayCharges")),
    /** When the place confirmed; the deposit is due within stays.payWithinHours. */
    confirmedAt: v.optional(v.number()),
    closed: v.optional(closed),
  })
    .index("by_touristId_and_resortId_and_status_and_checkIn", ["touristId", "resortId", "status", "checkIn"])
    .index("by_roomId_and_status_and_checkOut", ["roomId", "status", "checkOut"])
    .index("by_resortId_and_status", ["resortId", "status"])
    .index("by_resortId_and_checkIn", ["resortId", "checkIn"])
    .index("by_touristId_and_resortId_and_status_and_reply", ["touristId", "resortId", "status", "reply"])
    .index("by_touristId_and_resortId_and_promoId", ["touristId", "resortId", "promoId"])
    .index("by_touristId_and_resortId_and_promoName_and_promoId", ["touristId", "resortId", "stayPrice.promoName", "promoId"])
    .index("by_tenantId", ["tenantId"])
    // Stays still open and never scanned in (checkIns.unscannedStays): finished stays keep "confirmed", so they are left out by the key.
    .index("by_tenant_status_completed_checkedIn_checkOut", ["tenantId", "status", "completedAt", "checkedInAt", "checkOut"])
    .index("by_touristId", ["touristId"]),

  spotPhotos: defineTable({
    tenantId: v.id("tenants"),
    destinationId: v.id("destinations"),
    bookingId: v.id("bookings"),
    authorId: v.id("profiles"),
    photoId: v.optional(v.id("_storage")),
    sanitized: v.optional(v.boolean()),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
  }).index("by_bookingId", ["bookingId"])
    .index("by_authorId", ["authorId"])
    .index("by_destinationId_and_status", ["destinationId", "status"])
    .index("by_tenantId_and_status", ["tenantId", "status"]),

  stayReviews: defineTable({
    tenantId: v.id("tenants"),
    resortId: v.id("resorts"),
    stayId: v.id("resortBookings"),
    authorId: v.id("profiles"),
    rating: v.number(),
    comment: v.string(),
    photos: v.array(v.id("_storage")),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    moderationReason: v.optional(v.string()),
    /** The place's public answer to the review. */
    reply: v.optional(v.string()),
    repliedAt: v.optional(v.number()),
  }).index("by_stayId", ["stayId"])
    .index("by_authorId", ["authorId"])
    .index("by_resortId_and_status", ["resortId", "status"])
    .index("by_tenantId_and_status", ["tenantId", "status"]),

  reviews: defineTable({
    tenantId: v.id("tenants"),
    bookingId: v.id("bookings"),
    touristId: v.id("profiles"),
    driverId: v.id("drivers"),
    rating: v.number(),
    comment: v.string(),
  })
    .index("by_bookingId", ["bookingId"])
    .index("by_touristId", ["touristId"])
    .index("by_driverId", ["driverId"])
    .index("by_tenantId", ["tenantId"]),

  reports: defineTable({
    tenantId: v.id("tenants"),
    bookingId: v.union(v.id("bookings"), v.null()),
    reporterId: v.id("profiles"),
    driverId: v.id("drivers"),
    category: v.string(),
    serious: v.boolean(),
    text: v.string(),
    photoIds: v.array(v.id("_storage")),
    status: v.union(v.literal("open"), v.literal("resolved")),
    /** What the admin told the tourist when resolving it (R-06). */
    reply: v.optional(v.string()),
    resolvedAt: v.optional(v.number()),
    /** The admin found the complaint to be true (the weekly report's "confirmed complaints"). */
    confirmed: v.optional(v.boolean()),
  })
    .index("by_tenantId", ["tenantId"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_tenantId_and_status_and_serious", ["tenantId", "status", "serious"])
    .index("by_bookingId_and_reporterId", ["bookingId", "reporterId"])
    .index("by_reporterId_and_driverId_and_serious", ["reporterId", "driverId", "serious"]),

  /** Problems testers find in Kadao itself (bugReports.ts). Trip complaints are `reports`. */
  bugReports: defineTable({
    tenantId: v.id("tenants"),
    reporterId: v.id("profiles"),
    whatHappened: v.string(),
    steps: v.string(),
    expected: v.string(),
    severity: bugSeverity,
    phoneModel: v.string(),
    /** Empty when the problem is on the website. */
    appVersion: v.string(),
    photoIds: v.array(v.id("_storage")),
    status: bugStatus,
    /** What the admin told the tester. */
    reply: v.optional(v.string()),
    /** Since when it is Fixed or Won't fix: deleted 180 days later. */
    closedAt: v.optional(v.number()),
  })
    .index("by_tenantId", ["tenantId"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_tenantId_and_severity", ["tenantId", "severity"])
    .index("by_tenantId_and_status_and_severity", ["tenantId", "status", "severity"])
    .index("by_reporterId", ["reporterId"])
    .index("by_closedAt", ["closedAt"]),

  /** Booking-fee payments. Demo uses a mock provider; Phase 1 uses the GCash/Maya aggregator (webhook). */
  payments: defineTable({
    tenantId: v.id("tenants"),
    bookingId: v.id("bookings"),
    profileId: v.id("profiles"),
    /** "resort": a resort paid the fee for its guest's pick-up (never refunded to the tourist). */
    method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("credit"), v.literal("resort")),
    amount: v.number(),
    creditApplied: v.number(),
    reference: v.string(),
    status: v.union(v.literal("paid"), v.literal("failed")),
    /** Set once when the booking is cancelled: what went back to the method (demo: recorded) and to credit. */
    refund: v.optional(v.object({ toMethod: v.number(), toCredit: v.number(), at: v.number() })),
  })
    .index("by_bookingId", ["bookingId"])
    .index("by_profileId", ["profileId"])
    .index("by_bookingId_and_status", ["bookingId", "status"])
    .index("by_tenantId", ["tenantId"])
    .index("by_tenantId_and_status", ["tenantId", "status"]),

  /** P2-01: local tour guide certified by the LGU tourism office. Hidden until the admin verifies the certificate. */
  guides: defineTable({
    tenantId: v.id("tenants"),
    /** Kadao Trusted (G-08): the day its approved extra papers stop covering (lib/trust.ts). Missing = not Trusted. */
    trustedUntil: v.optional(v.string()),
    profileId: v.id("profiles"),
    bio: v.string(),
    specialties: v.array(v.string()),
    certificate: v.union(v.object({ number: v.string(), expiresOn: v.string() }), v.null()),
    /** The guide sent this certificate and Kadao has not checked it: it does not count toward Kadao Trusted yet. */
    certificateUnchecked: v.optional(v.boolean()),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("suspended"), v.literal("rejected")),
    /** Prices in centavos; the guide is paid in cash at the tour. */
    rates: v.object({ hourly: v.number(), photoAddOn: v.union(v.number(), v.null()), fullDayPackage: v.union(v.number(), v.null()) }),
    /** The guide's own switch: shown to tourists or paused. */
    visible: v.boolean(),
    rating: v.number(),
    ratingCount: v.number(),
    toursServed: v.number(),
    /** Tours that took place but the guide never scanned in; an admin closed them (checkIns.closeUnscannedTour). */
    missedCheckInScans: v.optional(v.number()),
    /** Set once the guide was told the certificate expired (daily job), cleared when renewed. */
    expiryNotifiedOn: v.optional(v.string()),
    /** Where Kadao pays the guide's share of late-cancelled tours (decided 2026-12-11), as for businesses. */
    payoutAccount: v.optional(v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() })),
    payoutsPaused: v.optional(v.object({ reason: v.string(), at: v.number(), by: v.id("profiles") })),
    payoutAccountChangedAt: v.optional(v.number()),
  })
    .index("by_profileId", ["profileId"])
    .index("by_status", ["status"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_tenantId_and_trustedUntil", ["tenantId", "trustedUntil"]),

  /** P2-12: a restaurant tourists can browse (and, from P2-13, pre-order from). Listed only when approved. */
  restaurants: defineTable({
    tenantId: v.id("tenants"),
    /** Kadao Trusted (G-08): the day its approved extra papers stop covering (lib/trust.ts). Missing = not Trusted. */
    trustedUntil: v.optional(v.string()),
    /** P2-15: where payouts go (the owner's own GCash, Maya or bank account). */
    payoutAccount: v.optional(v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() })),
    /** P2-15: payouts paused by the admin (for example during a dispute). */
    payoutsPaused: v.optional(v.object({ reason: v.string(), at: v.number(), by: v.id("profiles") })),
    /** When the owner last changed the payout account: payouts wait a while after a change (account takeover). */
    payoutAccountChangedAt: v.optional(v.number()),
    ownerId: v.union(v.id("profiles"), v.null()),
    name: v.string(),
    description: v.string(),
    cuisine: v.string(),
    address: v.string(),
    /** Map pin, set by the owner or an admin, never guessed from the address. Missing = not on the map, no rides to it. */
    location: v.optional(v.object({ lat: v.number(), lng: v.number() })),
    openingHours: v.string(),
    /** Weekly hours pre-orders must fall in (Manila time). Missing = not set yet: any time is accepted. */
    hours: v.optional(v.object({ open: v.string(), close: v.string(), closedDays: v.array(v.number()) })),
    phone: v.union(v.string(), v.null()),
    photoId: v.optional(v.id("_storage")),
    /** Demo seed only: a bundled sample photo (public path), used until the owner uploads one. */
    demoPhoto: v.optional(v.string()),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("suspended")),
    /** The owner's switch for taking pre-orders (P2-13). */
    acceptsPreorders: v.boolean(),
    /** How pre-ordered meals are served. Missing = dine-in only. */
    fulfillment: v.optional(v.object({ dineIn: v.boolean(), pickup: v.boolean(), delivery: v.boolean() })),
    /** The restaurant's own delivery fee (centavos) and where it delivers. */
    deliveryFee: v.optional(v.number()),
    deliveryArea: v.optional(v.string()),
    /** The owner's switch for event-space inquiries (parties, groups), with the space's capacity. */
    acceptsEvents: v.optional(v.boolean()),
    eventCapacity: v.optional(v.number()),
    eventDetails: v.optional(v.string()),
    /** Free listing (not a partner yet): the place's own socials. Tourists reach them through tracked links. */
    facebookUrl: v.optional(v.string()),
    instagramUrl: v.optional(v.string()),
    websiteUrl: v.optional(v.string()),
    /** Free listing: where Kadao emails tourists' inquiries (never shown on the public page). */
    businessEmail: v.optional(v.string()),
    /**
     * G-06: the paper on file (a business permit or a barangay business clearance), checked by the admin. Without it,
     * or past its expiry, the restaurant is not Verified and takes no online orders.
     */
    permit: v.optional(v.object({ kind: v.union(v.literal("business_permit"), v.literal("barangay_clearance")), expiresOn: v.string() })),
    permitFileId: v.optional(v.id("_storage")),
    permitUpload: v.optional(v.object({
      fileId: v.id("_storage"),
      kind: v.union(v.literal("business_permit"), v.literal("barangay_clearance")),
      expiresOn: v.string(),
      submittedAt: v.number(),
      status: v.union(v.literal("submitted"), v.literal("rejected")),
      note: v.optional(v.string()),
    })),
    /** The last expiry reminder sent ("<expiresOn>:<30|7|1|expired>"). */
    permitNotice: v.optional(v.string()),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_ownerId", ["ownerId"])
    .index("by_tenantId_and_trustedUntil", ["tenantId", "trustedUntil"]),

  /** P2-12: a dish or drink on a restaurant's menu. Prices are copied into each order when it is placed. */
  menuItems: defineTable({
    tenantId: v.id("tenants"),
    restaurantId: v.id("restaurants"),
    name: v.string(),
    description: v.string(),
    category: v.string(),
    price: v.number(),
    photoId: v.optional(v.id("_storage")),
    /** Demo seed only: a bundled sample photo (public path), used until the owner uploads one. */
    demoPhoto: v.optional(v.string()),
    available: v.boolean(),
    /** "Good for N people", if the restaurant says so. */
    serves: v.union(v.number(), v.null()),
  }).index("by_restaurantId", ["restaurantId"]),

  /**
   * Payments to businesses through the payment gateway's split payments (stays, restaurant pre-orders).
   * Demo: a mock gateway. The business share is held by the gateway, then released to the business
   * or refunded to the customer; Kadao only keeps its fee. Kadao never holds the business share.
   */
  /**
   * P2-14: a customer's refund claim on a served restaurant order, with photo proof. The restaurant
   * refunds (through the gateway), says it refunded in person, or declines; a declined, unanswered or
   * disputed claim can be escalated to the Kadao admin, whose decision is final.
   */
  restaurantClaims: defineTable({
    tenantId: v.id("tenants"),
    orderId: v.id("restaurantOrders"),
    restaurantId: v.id("restaurants"),
    touristId: v.id("profiles"),
    chargeId: v.id("gatewayCharges"),
    reason: v.union(v.literal("missing_item"), v.literal("wrong_item"), v.literal("quality"), v.literal("other")),
    details: v.string(),
    /** Asked back, centavos, at most the order's items total. */
    amount: v.number(),
    photos: v.array(v.id("_storage")),
    status: v.union(
      v.literal("open"), v.literal("in_person"), v.literal("declined"), v.literal("escalated"),
      v.literal("refunded"), v.literal("closed"),
    ),
    /** The restaurant answers before this; after it the customer may escalate. */
    answerBy: v.number(),
    answer: v.optional(v.object({
      kind: v.union(v.literal("refund"), v.literal("in_person"), v.literal("decline")),
      note: v.string(),
      photos: v.array(v.id("_storage")),
      amount: v.optional(v.number()),
      at: v.number(),
    })),
    /** "Refunded in person" closes at this time unless the customer disputes it. */
    confirmBy: v.optional(v.number()),
    escalatedAt: v.optional(v.number()),
    escalationNote: v.optional(v.string()),
    decision: v.optional(v.object({ by: v.id("profiles"), at: v.number(), outcome: v.union(v.literal("refund"), v.literal("close")), amount: v.optional(v.number()), note: v.string() })),
    /** What went back to the customer's method, and who decided it. */
    refunded: v.optional(v.object({ amount: v.number(), by: v.union(v.literal("restaurant"), v.literal("kadao")) })),
    closedHow: v.optional(v.union(v.literal("customer_confirmed"), v.literal("time_passed"), v.literal("admin"))),
    /** Photos deleted a year after the claim ended (privacy retention, decided 2026-12-06). */
    photosPurgedAt: v.optional(v.number()),
  })
    .index("by_orderId", ["orderId"])
    .index("by_touristId", ["touristId"])
    .index("by_restaurantId_and_status", ["restaurantId", "status"])
    .index("by_restaurantId", ["restaurantId"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_tenantId", ["tenantId"]),

  /**
   * Money a business owes Kadao: a claim refund after its share was released (P2-14), or a pick-up a
   * resort booked for its guest (paid by the resort, 2026-12-08). Taken out of its next payout (P2-15);
   * until then it is "pending". A business with no payouts to take it from pays Kadao directly and
   * an admin records it ("paid_direct").
   */
  businessDeductions: defineTable({
    tenantId: v.id("tenants"),
    business: v.union(v.object({ kind: v.literal("resort"), id: v.id("resorts") }), v.object({ kind: v.literal("restaurant"), id: v.id("restaurants") }), v.object({ kind: v.literal("guide"), id: v.id("guides") })),
    /** The charge a claim refund belongs to (none for a pick-up). */
    chargeId: v.optional(v.id("gatewayCharges")),
    claimId: v.optional(v.id("restaurantClaims")),
    /** The resort pick-up this charges for. */
    bookingId: v.optional(v.id("bookings")),
    amount: v.number(),
    reason: v.string(),
    status: v.union(v.literal("pending"), v.literal("deducted"), v.literal("paid_direct")),
    /** The payout it was taken from. */
    payoutId: v.optional(v.id("businessPayouts")),
    /** Paid to Kadao directly (GCash, Maya, bank or cash), recorded by an admin. */
    paidDirect: v.optional(v.object({ method: v.union(v.literal("cash"), v.literal("gcash"), v.literal("maya"), v.literal("bank")), reference: v.string(), at: v.number(), by: v.id("profiles") })),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_chargeId", ["chargeId"])
    .index("by_bookingId", ["bookingId"])
    .index("by_businessId", ["business.id"])
    .index("by_businessId_and_status", ["business.id", "status"]),

  /**
   * P2-15: money paid out to a business's own account (demo gateway: recorded, not sent). Each payout
   * covers the released shares not paid before, minus the deductions owed; both are linked to it.
   */
  /**
   * The drivers' share of booking fees, paid to them outside Kadao (cash, GCash, Maya or bank) and
   * recorded here by the admin with its reference. Each covers every unsettled completed or no-show
   * trip of the driver at that time (bookings.feeShareSettlementId).
   */
  driverSettlements: defineTable({
    tenantId: v.id("tenants"),
    driverId: v.id("drivers"),
    amount: v.number(),
    trips: v.number(),
    method: v.union(v.literal("cash"), v.literal("gcash"), v.literal("maya"), v.literal("bank")),
    reference: v.string(),
    note: v.optional(v.string()),
    sentBy: v.id("profiles"),
    /** The account the money went to (missing for cash and for payments recorded before 2026-12-09). */
    account: v.optional(v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() })),
    /** The pay weeks covered: trips finished before this time (Monday 00:00 Manila). */
    through: v.optional(v.number()),
  })
    .index("by_driverId", ["driverId"])
    .index("by_tenantId", ["tenantId"]),

  businessPayouts: defineTable({
    tenantId: v.id("tenants"),
    business: v.union(v.object({ kind: v.literal("resort"), id: v.id("resorts") }), v.object({ kind: v.literal("restaurant"), id: v.id("restaurants") }), v.object({ kind: v.literal("guide"), id: v.id("guides") })),
    amount: v.number(),
    /** Released shares included, before deductions. */
    gross: v.number(),
    deductions: v.number(),
    charges: v.number(),
    account: v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() }),
    reference: v.string(),
    sentBy: v.id("profiles"),
    /** 1 for the business's first payout, then 2, 3, … */
    sequence: v.optional(v.number()),
    /** All payouts to the business so far, this one included (statements read only the latest). */
    runningTotals: v.optional(v.object({ amount: v.number(), gross: v.number(), deductions: v.number() })),
  })
    .index("by_businessId", ["business.id"])
    .index("by_tenantId", ["tenantId"]),

  gatewayCharges: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    subject: v.union(
      v.object({ kind: v.literal("stay"), id: v.id("resortBookings") }),
      v.object({ kind: v.literal("restaurantOrder"), id: v.id("restaurantOrders") }),
      v.object({ kind: v.literal("event"), id: v.id("restaurantEvents") }),
      v.object({ kind: v.literal("guide"), id: v.id("guideBookings") }),
    ),
    /** A guide's booking has no business share: only Kadao's fee is paid online. */
    business: v.union(v.object({ kind: v.literal("resort"), id: v.id("resorts") }), v.object({ kind: v.literal("restaurant"), id: v.id("restaurants") }), v.object({ kind: v.literal("guide"), id: v.id("guides") })),
    method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("card")),
    /** Charged to the customer's method (businessShare + kadaoFee − creditApplied). */
    charged: v.number(),
    /** Kadao credit used: only ever against Kadao's fee. */
    creditApplied: v.number(),
    businessShare: v.number(),
    kadaoFee: v.number(),
    status: v.union(v.literal("held"), v.literal("released"), v.literal("refunded")),
    /** Refunded to the customer's method so far. */
    refunded: v.number(),
    reference: v.string(),
    /** P2-15: the payout that paid the released share out. */
    payoutId: v.optional(v.id("businessPayouts")),
  })
    .index("by_tenantId", ["tenantId"])
    .index("by_profileId", ["profileId"])
    .index("by_businessId", ["business.id"])
    .index("by_businessId_and_status_and_payoutId", ["business.id", "status", "payoutId"]),

  /** P2-13: a table booking with pre-ordered dishes, paid in full online through the gateway. */
  restaurantOrders: defineTable({
    tenantId: v.id("tenants"),
    restaurantId: v.id("restaurants"),
    touristId: v.id("profiles"),
    /** Tenant-local date and time of the visit. */
    date: v.string(),
    time: v.string(),
    pax: v.number(),
    note: v.string(),
    /** Copies of the dishes at order time (later menu changes do not affect this order). */
    items: v.array(v.object({ menuItemId: v.id("menuItems"), name: v.string(), price: v.number(), qty: v.number() })),
    quote: v.object({ itemsTotal: v.number(), deliveryFee: v.optional(v.number()), bookingFee: v.number(), total: v.number() }),
    /** Missing = dine-in (orders placed before pickup and delivery existed). */
    fulfillment: v.optional(v.union(v.literal("dine_in"), v.literal("pickup"), v.literal("delivery"))),
    deliveryAddress: v.optional(v.string()),
    /** Where the customer dropped the map pin for delivery (optional, helps the rider find the place). */
    deliveryPin: v.optional(v.object({ lat: v.number(), lng: v.number() })),
    status: v.union(
      v.literal("pending_payment"), v.literal("requested"), v.literal("confirmed"), v.literal("preparing"),
      v.literal("cooking"), v.literal("ready"), v.literal("out_for_delivery"),
      v.literal("served"), v.literal("no_show"), v.literal("declined"), v.literal("expired"), v.literal("cancelled"),
    ),
    chargeId: v.optional(v.id("gatewayCharges")),
    /** Delivery: the restaurant's rider, the secret link the rider opens to share GPS, and the last position. */
    riderId: v.optional(v.id("restaurantRiders")),
    riderToken: v.optional(v.string()),
    /** Deprecated: the rider's position now lives in `liveRiderLocations` (a ping no longer rewrites the order). */
    riderLocation: v.optional(v.object({ lat: v.number(), lng: v.number(), at: v.number() })),
    /** When each phase started (ms), for the customer's live order tracker. */
    phaseAt: v.optional(v.object({
      confirmed: v.optional(v.number()), preparing: v.optional(v.number()), cooking: v.optional(v.number()),
      ready: v.optional(v.number()), out_for_delivery: v.optional(v.number()), served: v.optional(v.number()),
    })),
    /** The restaurant must accept or decline before this time, or the order expires (full refund). */
    respondBy: v.optional(v.number()),
    declineReason: v.optional(v.string()),
    /** Who cancelled it, saved since 2026-12-25; older cancelled orders have none and just say "Cancelled". */
    cancelledBy: v.optional(v.union(v.literal("customer"), v.literal("restaurant"), v.literal("kadao"))),
    code: v.string(),
    /** When the restaurant scanned the customer's check-in QR (checkIns.ts): the proof the customer came. */
    checkedInAt: v.optional(v.number()),
  })
    .index("by_touristId", ["touristId"])
    .index("by_restaurantId_and_status", ["restaurantId", "status"])
    .index("by_restaurantId", ["restaurantId"])
    .index("by_tenantId", ["tenantId"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_tenantId_and_code", ["tenantId", "code"])
    .index("by_riderToken", ["riderToken"]),

  /** The restaurant's own delivery riders. Delivery is offered only by restaurants with an active rider. */
  restaurantRiders: defineTable({
    tenantId: v.id("tenants"),
    restaurantId: v.id("restaurants"),
    name: v.string(),
    phone: v.string(),
    /** Motorcycle or tricycle plate number, shown to the customer. */
    plate: v.string(),
    vehicle: v.string(),
    photoId: v.optional(v.id("_storage")),
    active: v.boolean(),
  }).index("by_restaurantId", ["restaurantId"]),

  /** P2-16: an inquiry to book a restaurant's event space. No payment: the restaurant replies with its terms. */
  restaurantEvents: defineTable({
    tenantId: v.id("tenants"),
    restaurantId: v.id("restaurants"),
    touristId: v.id("profiles"),
    /** Tenant-local date and start time. */
    date: v.string(),
    time: v.string(),
    guests: v.number(),
    occasion: v.string(),
    message: v.string(),
    status: v.union(v.literal("requested"), v.literal("accepted"), v.literal("declined"), v.literal("cancelled")),
    reply: v.optional(v.string()),
    /** Q24: the deposit the place asked when accepting (centavos, business share) and Kadao's fee on top. */
    deposit: v.optional(v.number()),
    bookingFee: v.optional(v.number()),
    /** The paid deposit (gateway charge, held until the event is done). */
    chargeId: v.optional(v.id("gatewayCharges")),
    /** When the place marked the event done (the deposit is then released to it). */
    completedAt: v.optional(v.number()),
    cancelledBy: v.optional(v.union(v.literal("customer"), v.literal("restaurant"))),
    /** Nobody answered before the date passed (closeUnanswered). */
    closed: v.optional(v.object({ by: v.literal("no_answer") })),
  })
    .index("by_touristId", ["touristId"])
    .index("by_touristId_and_restaurantId_and_status", ["touristId", "restaurantId", "status"])
    .index("by_restaurantId_and_status", ["restaurantId", "status"])
    .index("by_restaurantId", ["restaurantId"]),

  /**
   * A ride a tourist saved while none can be booked yet (rideRequests.ts, decided 2026-12-16). Not a booking. They are
   * told once when it can be booked; deleted 7 days later, or 90 days after it was saved.
   */
  rideRequests: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    vehicle: landVehicle,
    tripType,
    /** Ride place ids and their names when saved. No drop-off for a half or whole day. */
    from: v.string(),
    fromName: v.string(),
    to: v.optional(v.string()),
    toName: v.optional(v.string()),
    pickupAt: v.number(),
    returnAt: v.optional(v.number()),
    notifiedAt: v.optional(v.number()),
  })
    .index("by_profileId", ["profileId"])
    .index("by_notifiedAt", ["notifiedAt"])
    .index("by_tenantId_and_vehicle_and_notifiedAt", ["tenantId", "vehicle", "notifiedAt"]),

  /** A tourist's saved stays, restaurants, dishes, tours and guides (favorite drivers stay on the profile). */
  favorites: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    kind: v.union(v.literal("stay"), v.literal("restaurant"), v.literal("dish"), v.literal("tour"), v.literal("guide")),
    /** The saved document's id (resorts, restaurants, menuItems, tours or guides). */
    targetId: v.string(),
  })
    .index("by_profileId_and_kind", ["profileId", "kind"])
    .index("by_profileId_and_kind_and_targetId", ["profileId", "kind", "targetId"]),

  mediaUploads: defineTable({
    storageId: v.id("_storage"),
    profileId: v.id("profiles"),
    purpose: mediaPurpose,
    expiresAt: v.number(),
  }).index("by_storageId", ["storageId"]).index("by_profileId", ["profileId"]).index("by_expiresAt", ["expiresAt"]),

  /** Results of money and booking mutations by idempotency key, so a retried call is not applied twice (lib/idempotency.ts). */
  idempotencyKeys: defineTable({
    key: v.string(),
    /** The auth user who sent it ("anonymous" when signed out). */
    owner: v.string(),
    fn: v.string(),
    requestHash: v.optional(v.string()),
    result: v.any(),
    createdAt: v.number(),
  }).index("by_key", ["key"]).index("by_createdAt", ["createdAt"]),

  /** Server-maintained Manila date used to invalidate public guide listings at midnight. */
  guideCalendarClock: defineTable({ date: v.string() }),

  /** P2-02: a day the guide marked available (tenant-local date). */
  guideDays: defineTable({
    tenantId: v.id("tenants"),
    guideId: v.id("guides"),
    date: v.string(),
  }).index("by_guideId_and_date", ["guideId", "date"]),

  /** P2-02: a tourist's request for a guide on one day. The quote is computed on the server from the guide's rates. */
  guideBookings: defineTable({
    tenantId: v.id("tenants"),
    guideId: v.id("guides"),
    touristId: v.id("profiles"),
    date: v.string(),
    startTime: v.string(),
    groupSize: v.number(),
    request: v.union(v.object({ kind: v.literal("hourly"), hours: v.number(), photoAddOn: v.boolean() }), v.object({ kind: v.literal("fullDay") })),
    quote: v.object({ lines: v.array(v.object({ label: v.string(), amount: v.number() })), total: v.number() }),
    note: v.string(),
    status: v.union(v.literal("requested"), v.literal("accepted"), v.literal("declined"), v.literal("cancelled"), v.literal("completed")),
    /** The guide's plan for the day, added when accepting. */
    itinerary: v.optional(v.string()),
    /** Kadao's fee, set when the guide accepts (guideFees.ts); paid by `chargeId` before `payBy`. */
    fee: v.optional(v.number()),
    payBy: v.optional(v.number()),
    chargeId: v.optional(v.id("gatewayCharges")),
    closed: v.optional(closed),
    /** When the guide scanned the tourist's check-in QR (checkIns.ts): the tour started, with proof the tourist came. */
    checkedInAt: v.optional(v.number()),
  })
    .index("by_guideId_and_status", ["guideId", "status"])
    .index("by_guideId_and_status_and_date", ["guideId", "status", "date"])
    // Tours never scanned in (checkIns.unscannedTours).
    .index("by_tenantId_and_status_and_checkedInAt_and_date", ["tenantId", "status", "checkedInAt", "date"])
    .index("by_touristId_and_guideId_and_status_and_date", ["touristId", "guideId", "status", "date"])
    .index("by_guideId_and_date", ["guideId", "date"])
    .index("by_tenantId", ["tenantId"])
    .index("by_touristId", ["touristId"])
    .index("by_touristId_and_status", ["touristId", "status"]),

  /** P2-02: one rating per completed guide booking; the guide may reply once. */
  /**
   * Check-in QR (2026-12-20): one secret token per stay, food order or guided tour, shown to the tourist as a QR. The
   * partner scans it at arrival and again at the end; the scans are the only proof, and each moves the booking on.
   * `bookingId` is the id in the table for `kind`.
   */
  checkIns: defineTable({
    tenantId: v.id("tenants"),
    kind: v.union(v.literal("stay"), v.literal("food"), v.literal("tour")),
    bookingId: v.string(),
    touristId: v.id("profiles"),
    token: v.string(),
    /** First scan: arrival (stay checked in, tour started, customer at the restaurant). */
    scannedAt: v.optional(v.number()),
    scannedBy: v.optional(v.id("profiles")),
    /** Second scan: the booking done (stay checked out, tour finished, order handed over). */
    finishedAt: v.optional(v.number()),
    finishedBy: v.optional(v.id("profiles")),
  })
    .index("by_token", ["token"])
    .index("by_touristId", ["touristId"])
    .index("by_kind_and_bookingId", ["kind", "bookingId"]),

  guideReviews: defineTable({
    tenantId: v.id("tenants"),
    guideId: v.id("guides"),
    guideBookingId: v.id("guideBookings"),
    touristId: v.id("profiles"),
    rating: v.number(),
    comment: v.string(),
    reply: v.optional(v.string()),
  })
    .index("by_guideId", ["guideId"])
    .index("by_touristId", ["touristId"])
    .index("by_guideBookingId", ["guideBookingId"]),

  /**
   * Booking chat (decided 2026-12-09): the tourist and the other side of one booking (driver, resort or
   * restaurant). Text only; deleted after 90 days (daily job). Staff read a chat only when it is reported.
   */
  chatMessages: defineTable({
    tenantId: v.id("tenants"),
    /** "<kind>:<id>" of the booking (see chatThread). */
    threadKey: v.string(),
    senderId: v.id("profiles"),
    body: v.string(),
  }).index("by_threadKey", ["threadKey"]).index("by_senderId", ["senderId"]),

  /** When each person last read a chat (for the unread count). */
  chatReads: defineTable({
    threadKey: v.string(),
    profileId: v.id("profiles"),
    readAt: v.number(),
  }).index("by_threadKey_and_profileId", ["threadKey", "profileId"]).index("by_profileId_and_readAt", ["profileId", "readAt"]),

  /** Someone who does not want chat messages from another person, in any booking. Their bookings go on as before. */
  chatBlocks: defineTable({
    blockerId: v.id("profiles"),
    blockedId: v.id("profiles"),
  }).index("by_blockerId_and_blockedId", ["blockerId", "blockedId"]).index("by_blockedId", ["blockedId"]),

  /** A chat someone reported: only then can staff read it (logged in the audit log). */
  chatReports: defineTable({
    tenantId: v.id("tenants"),
    thread: chatThread,
    threadKey: v.string(),
    reporterId: v.id("profiles"),
    reason: v.string(),
    status: v.union(v.literal("open"), v.literal("closed")),
    resolution: v.optional(v.string()),
    closedBy: v.optional(v.id("profiles")),
  }).index("by_tenantId_and_status", ["tenantId", "status"]).index("by_threadKey", ["threadKey"]).index("by_reporterId", ["reporterId"]),

  notifications: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    type: v.union(v.literal("booking"), v.literal("promotion"), v.literal("system")),
    title: v.string(),
    body: v.string(),
    bookingId: v.union(v.id("bookings"), v.null()),
    /** A new chat message: the phone opens that chat when the alert is tapped. */
    chat: v.optional(chatThread),
    staffQueue: v.optional(v.union(v.literal("sos"), v.literal("reports"))),
    /** "Did you stay?" (G-10): the inquiry the tourist answers Yes or No to from this notice. */
    stayCheck: v.optional(v.id("listingInquiries")),
    /** A saved ride that can be booked now: tapping the notice opens the booking page. */
    rideRequest: v.optional(v.id("rideRequests")),
    /** The role was just given: tapping the notice opens its form (license, papers), which Kadao checks before any job. */
    partnerForm: v.optional(v.union(v.literal("driver"), v.literal("guide"))),
    read: v.boolean(),
  }).index("by_profileId", ["profileId"]).index("by_profileId_and_read", ["profileId", "read"]),

  /** Phones with the Kadao app that get alerts for this person's notices (Expo push tokens). */
  pushTokens: defineTable({
    profileId: v.id("profiles"),
    token: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android")),
    updatedAt: v.number(),
  }).index("by_profileId", ["profileId"]).index("by_token", ["token"]),

  /** D-09: SOS presses (location shared by the phone). Counted as incidents for the LGU. */
  sosEvents: defineTable({
    tenantId: v.id("tenants"),
    acknowledgedAt: v.optional(v.number()),
    profileId: v.id("profiles"),
    bookingId: v.union(v.id("bookings"), v.null()),
    lat: v.union(v.number(), v.null()),
    lng: v.union(v.number(), v.null()),
    /** True while precise coordinates are stored; cleared after 30 days (safety.purgeOldSosLocations). */
    located: v.optional(v.boolean()),
    /** Pressed without signal: when it was pressed (it arrived at _creationTime). */
    pressedAt: v.optional(v.number()),
    /** The phone's id for this press, so a resend is not a second incident. */
    clientEventId: v.optional(v.string()),
  })
    .index("by_clientEventId", ["clientEventId"])
    .index("by_tenantId", ["tenantId"])
    .index("by_tenantId_and_acknowledgedAt", ["tenantId", "acknowledgedAt"])
    .index("by_located", ["located"])
    .index("by_profileId", ["profileId"]),

  /** Append-only credit ledger. Never patch or delete rows. */
  ledgerEntries: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    kind: v.union(
      v.literal("credit_cancellation"),
      v.literal("credit_promo"),
      v.literal("debit_checkout"),
      v.literal("debit_cash_refund"),
    ),
    amount: v.number(),
    ref: v.string(),
    balanceAfter: v.optional(v.number()),
    /** The part of `amount` that is promo credit, and the promo credit left after it (missing before 2026-12-10). */
    promo: v.optional(v.number()),
    promoAfter: v.optional(v.number()),
  })
    .index("by_profileId", ["profileId"])
    .index("by_profileId_and_ref", ["profileId", "ref"])
    .index("by_tenantId", ["tenantId"]),

  /**
   * P1-15: cash-out of in-app credit to the customer's own GCash, Maya or bank account. The transfer
   * is made by hand (MVP); the staff member records its reference, which writes `debit_cash_refund`.
   */
  /**
   * Q22: a guest asks for a paid stay deposit back (deposit and Kadao's fee, while the gateway still
   * holds it). The Kadao admin checks with the place and approves (full refund to the original
   * method, the stay is cancelled) or rejects with a reason. One open request per stay.
   */
  stayRefundRequests: defineTable({
    tenantId: v.id("tenants"),
    stayId: v.id("resortBookings"),
    resortId: v.id("resorts"),
    touristId: v.id("profiles"),
    reason: v.string(),
    status: v.union(v.literal("requested"), v.literal("approved"), v.literal("rejected")),
    decidedBy: v.optional(v.id("profiles")),
    /** Approved: what went back to the guest (centavos). Less than the payment = a partial refund. */
    amount: v.optional(v.number()),
    decidedAt: v.optional(v.number()),
    /** The admin's note: why it was rejected, or what was agreed with the place. Shown to the guest. */
    note: v.optional(v.string()),
  })
    .index("by_stayId", ["stayId"])
    .index("by_touristId", ["touristId"])
    .index("by_tenantId_and_status", ["tenantId", "status"]),

  refundRequests: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    amount: v.number(),
    reason: v.string(),
    payout: v.object({
      method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")),
      accountName: v.string(),
      accountNumber: v.string(),
    }),
    status: v.union(v.literal("requested"), v.literal("sent"), v.literal("rejected")),
    /** "customer": asked in the app; "staff": recorded by staff after a call or message. */
    source: v.union(v.literal("customer"), v.literal("staff")),
    /** A 3rd (or later) request within 30 days: admin review. */
    flagged: v.boolean(),
    decidedBy: v.optional(v.id("profiles")),
    decidedAt: v.optional(v.number()),
    /** Reference of the manual transfer (GCash/Maya/bank). */
    paymentRef: v.optional(v.string()),
    /** Rejection reason or staff note, shown to the customer when rejected. */
    note: v.optional(v.string()),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_profileId", ["profileId"]),

  accountInvites: defineTable({
    tenantId: v.id("tenants"),
    email: v.optional(v.string()),
    role,
    actorId: v.id("profiles"),
    status: v.union(v.literal("sending"), v.literal("pending"), v.literal("accepted"), v.literal("revoked"), v.literal("failed"), v.literal("delivery_unknown"), v.literal("access_removed")),
    expiresAt: v.number(),
    clerkInvitationId: v.optional(v.string()),
    clerkRevocation: v.optional(v.union(v.literal("pending"), v.literal("complete"), v.literal("failed"))),
    grantedRole: v.optional(v.boolean()),
    acceptedBy: v.optional(v.id("profiles")),
    /** The access request this invite answers: its status follows the invite (sent, accepted, expired). */
    leadId: v.optional(v.id("partnerLeads")),
    /** G-05: a free listing the invited owner takes over on accepting (it must still have no owner then). */
    claim: v.optional(v.object({ kind: v.union(v.literal("resort"), v.literal("restaurant")), id: v.string(), name: v.string() })),
    /** G-05: a business not on Kadao yet; the owner sets up its listing after accepting (hidden until approved). */
    businessName: v.optional(v.string()),
  })
    .index("by_tenantId", ["tenantId"])
    .index("by_acceptedBy_and_role_and_status", ["acceptedBy", "role", "status"])
    .index("by_tenantId_and_email_and_status", ["tenantId", "email", "status"])
    .index("by_tenantId_and_claimId_and_status", ["tenantId", "claim.id", "status"]),

  /**
   * Manual payments (decided 2026-12-07, until a payment gateway is connected): the customer pays
   * Kadao's GCash or Maya QR in their own app, then sends the reference number here. An admin checks
   * it against the wallet and confirms (the booking is then paid exactly as a gateway payment) or rejects.
   */
  manualPayments: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    subject: manualPaymentSubject,
    method: v.union(v.literal("gcash"), v.literal("maya")),
    /** What the customer was asked to send (after their Kadao credit). */
    amount: v.number(),
    /** The customer's wallet reference number (upper case). */
    reference: v.string(),
    proofId: v.optional(v.id("_storage")),
    /** "returned": the money arrived but the booking cannot use it, so it is sent back (refundTransfers). */
    status: v.union(v.literal("submitted"), v.literal("confirmed"), v.literal("rejected"), v.literal("returned")),
    reviewedBy: v.optional(v.id("profiles")),
    reviewedAt: v.optional(v.number()),
    reason: v.optional(v.string()),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_subjectId", ["subject.id"])
    .index("by_tenantId_and_reference", ["tenantId", "reference"])
    .index("by_profileId", ["profileId"]),

  /** QR money staff must send back to the customer's GCash or Maya by hand (refundTransfers.ts). */
  refundTransfers: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    method: v.union(v.literal("gcash"), v.literal("maya")),
    amount: v.number(),
    /** Reference of the original payment. */
    paidReference: v.string(),
    reason: v.string(),
    status: v.union(v.literal("waiting"), v.literal("sent")),
    /** Reference of the transfer back. */
    reference: v.optional(v.string()),
    sentBy: v.optional(v.id("profiles")),
    sentAt: v.optional(v.number()),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_profileId_and_status", ["profileId", "status"]),

  /** R-04: admin alerts already sent (opsWatch.ts), so each goes out once. */
  opsAlerts: defineTable({
    tenantId: v.id("tenants"),
    key: v.string(),
  }).index("by_key", ["key"]),

  /** Kadao's ride rate card, versioned: the Super Admin publishes a new version; bookings keep theirs. */
  rideRates: defineTable({
    tenantId: v.id("tenants"),
    version: v.number(),
    card: rateCard,
    publishedBy: v.id("profiles"),
  }).index("by_tenantId_and_version", ["tenantId", "version"]),
  accountRequests: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    topic: v.string(),
    details: v.string(),
    status: v.union(v.literal("open"), v.literal("resolved")),
    response: v.optional(v.string()),
    submittedAt: v.number(),
  })
    .index("by_profileId", ["profileId"])
    .index("by_tenantId_and_status_and_submittedAt", ["tenantId", "status", "submittedAt"]),


  /**
   * Free-listing leads (decided 2026-12-13): a tourist opened a resort or restaurant page, or tapped
   * one of its contact links, with where they came from. Anonymous: a random browser id, no account.
   * One row per visitor, listing, event and day. Deleted after 180 days.
   */
  listingLeads: defineTable({
    tenantId: v.id("tenants"),
    kind: v.union(v.literal("resort"), v.literal("restaurant")),
    listingId: v.string(),
    event: v.union(v.literal("view"), v.literal("contact")),
    channel: v.union(v.literal("facebook"), v.literal("instagram"), v.literal("website"), v.literal("phone"), v.null()),
    source: v.string(),
    medium: v.string(),
    campaign: v.union(v.string(), v.null()),
    /** "web" or "app". */
    via: v.union(v.literal("web"), v.literal("app")),
    visitor: v.string(),
    day: v.string(),
    at: v.number(),
  })
    .index("by_tenantId_and_at", ["tenantId", "at"])
    .index("by_visitor_and_day", ["visitor", "day"]),

  /**
   * Inquiries for free listings (G-02, decided 2026-12-14): a tourist asks Kadao to pass their details to a
   * business that is not a partner yet. Kadao emails the business when it can, or an admin forwards it by hand.
   * Kept 180 days (listingInquiries.purgeOld).
   */
  /**
   * Kadao Trusted (G-08): extra papers a partner sends (or an admin records after seeing them). Trusted with 2
   * approved ones not expired, on top of Verified. Files are private; deleted with the row.
   */
  partnerPapers: defineTable({
    tenantId: v.id("tenants"),
    kind: v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"), v.literal("driver")),
    /** The resort, restaurant, guide or driver id. */
    listingId: v.string(),
    paper: v.union(
      v.literal("dot_accreditation"), v.literal("dti_sec"), v.literal("bir_2303"), v.literal("fire_safety"), v.literal("sanitary_permit"),
      v.literal("first_aid"), v.literal("nbi_clearance"), v.literal("nbi_police_clearance"), v.literal("marina_papers"),
    ),
    /** Missing when an admin recorded a paper seen in person. */
    fileId: v.optional(v.id("_storage")),
    expiresOn: v.string(),
    status: v.union(v.literal("submitted"), v.literal("approved"), v.literal("rejected")),
    note: v.optional(v.string()),
    sentBy: v.id("profiles"),
    sentAt: v.number(),
    decidedBy: v.optional(v.id("profiles")),
    /** The expiry reminder last sent ("<expiresOn>:<30|7|1|expired>"), so each goes once. */
    notice: v.optional(v.string()),
  })
    .index("by_listingId_and_status", ["listingId", "status"])
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_status_and_expiresOn", ["status", "expiresOn"]),

  listingInquiries: defineTable({
    tenantId: v.id("tenants"),
    /** "driver": a ride request for a free-listed driver (freePeople); staff call the driver. */
    kind: v.union(v.literal("resort"), v.literal("restaurant"), v.literal("driver")),
    listingId: v.string(),
    listingName: v.string(),
    name: v.string(),
    mobile: v.string(),
    /** Stays: check-in and check-out; restaurants: the date (dateTo null) and a time. */
    dateFrom: v.union(v.string(), v.null()),
    dateTo: v.union(v.string(), v.null()),
    time: v.union(v.string(), v.null()),
    guests: v.number(),
    message: v.string(),
    status: v.union(v.literal("new"), v.literal("sent"), v.literal("booked"), v.literal("no_booking"), v.literal("spam")),
    /** How it reached the business: Kadao's email at once, the end-of-day summary, or an admin by hand. */
    sentBy: v.union(v.literal("email"), v.literal("summary"), v.literal("admin"), v.null()),
    /** Over the business's emails for the day: goes in that day's summary. */
    inSummary: v.boolean(),
    nights: v.union(v.number(), v.null()),
    amount: v.union(v.number(), v.null()),
    note: v.union(v.string(), v.null()),
    source: v.union(v.string(), v.null()),
    medium: v.union(v.string(), v.null()),
    handledBy: v.union(v.id("profiles"), v.null()),
    handledAt: v.union(v.number(), v.null()),
    day: v.string(),
    at: v.number(),
    /** The signed-in tourist who sent it: asked "Did you stay?" a day after the dates (G-10). */
    profileId: v.optional(v.id("profiles")),
    /** When to ask "Did you stay?"; removed once asked (or when there is nobody to ask). */
    followUpOn: v.optional(v.string()),
    /** The tourist's answer. A Yes marks it Booked, unconfirmed until an admin reviews it. */
    touristSaid: v.optional(v.union(v.literal("stayed"), v.literal("did_not_stay"))),
  })
    .index("by_followUpOn", ["followUpOn"])
    .index("by_profileId", ["profileId"])
    .index("by_tenantId_and_status_and_at", ["tenantId", "status", "at"])
    .index("by_tenantId_and_at", ["tenantId", "at"])
    .index("by_mobile_and_day", ["mobile", "day"])
    .index("by_tenantId_and_mobile_and_status", ["tenantId", "mobile", "status"])
    .index("by_listingId_and_day", ["listingId", "day"])
    .index("by_inSummary_and_day", ["inSummary", "day"]),

  /**
   * Share codes (G-01, decided 2026-12-14): one short random code per account, added as `ref` to the links a
   * signed-in customer shares. Never the account id, name or phone.
   */
  shareCodes: defineTable({ profileId: v.id("profiles"), code: v.string() })
    .index("by_profileId", ["profileId"])
    .index("by_code", ["code"]),

  /** Visits from a shared listing link, credited to the sharer when the `ref` code is known. Kept 180 days. */
  shareVisits: defineTable({
    tenantId: v.id("tenants"),
    kind: v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide")),
    listingId: v.string(),
    sharerId: v.union(v.id("profiles"), v.null()),
    /** One of SHARE_MEDIUMS (core), else "unknown". */
    medium: v.string(),
    visitor: v.string(),
    day: v.string(),
    at: v.number(),
  })
    .index("by_tenantId_and_at", ["tenantId", "at"])
    .index("by_visitor_and_day", ["visitor", "day"]),

  /**
   * "Traffic we send" (G-07, decided 2026-12-14): one row per business, guide or driver and day, so the admin table
   * and the one-page report read a few rows instead of every lead. Leads, inquiries and shares add to it as they
   * happen; bookings on Kadao (stays, guide tours, restaurant orders, rides) are counted each night for the day before.
   */
  trafficDays: defineTable({
    tenantId: v.id("tenants"),
    day: v.string(),
    kind: v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"), v.literal("driver")),
    listingId: v.string(),
    views: v.number(),
    visitors: v.number(),
    contacts: v.number(),
    /** Page views by source ("facebook / social"), at most 20 sources a day. */
    sources: v.record(v.string(), v.number()),
    inquiries: v.number(),
    /** Inquiries the admins marked Booked, and the amount they reported (centavos). */
    booked: v.number(),
    bookedValue: v.number(),
    shares: v.number(),
    /** Bookings on Kadao that day (drivers: rides finished), and their value (drivers: fare and share). Centavos. */
    bookings: v.number(),
    bookingValue: v.number(),
  })
    .index("by_tenantId_and_day", ["tenantId", "day"])
    .index("by_listingId_and_day", ["listingId", "day"]),

  /** Public submissions counted per town, kind and day ("inquiries", "shares"): a script cannot flood a table. */
  /** A passed bot check waiting for its form or sign-in (lib/botPass.ts). `key` is a hash, never the phone or email. */
  botPasses: defineTable({ key: v.string(), expiresAt: v.number() }).index("by_key", ["key"]).index("by_expiresAt", ["expiresAt"]),
  dailyCounters: defineTable({ tenantId: v.id("tenants"), key: v.string(), day: v.string(), count: v.number() })
    .index("by_tenantId_and_key_and_day", ["tenantId", "key", "day"]),

  /** Leads counted per town and day: anonymous counting stops at a daily cap (listingLeads.track). */
  listingLeadDays: defineTable({ tenantId: v.id("tenants"), day: v.string(), count: v.number() })
    .index("by_tenantId_and_day", ["tenantId", "day"]),

  /**
   * Email budget (decided 2026-12-14): Resend's free plan allows 100 emails a day and 3,000 a month, so Kadao
   * counts what it sends. One row per day ("d:2026-12-14") and per month ("m:2026-12").
   */
  emailUsage: defineTable({
    key: v.string(),
    total: v.number(),
    invite: v.number(),
    code: v.number(),
    notice: v.number(),
    inquiry: v.number(),
    report: v.number(),
    /** Warning levels (80, 100 %) super admins were already told about. */
    warned: v.array(v.number()),
  }).index("by_key", ["key"]),

  /** The email limits, set by a super admin (one row; defaults when missing). */
  emailBudget: defineTable({
    dailyLimit: v.number(),
    monthlyLimit: v.number(),
    inquiryDaily: v.number(),
    perBusinessDaily: v.number(),
  }),

  /** The emails Kadao sent in the last week, with Resend's delivery status. Deleted after 7 days (privacy). */
  emailLog: defineTable({
    at: v.number(),
    /** An invite email: a bounce flags the access request it answers. */
    inviteId: v.optional(v.id("accountInvites")),
    kind: v.union(v.literal("invite"), v.literal("code"), v.literal("notice"), v.literal("inquiry"), v.literal("report")),
    to: v.string(),
    subject: v.string(),
    emailId: v.string(),
    status: v.string(),
    bounced: v.boolean(),
  })
    .index("by_at", ["at"])
    .index("by_emailId", ["emailId"]),

  /**
   * Requests for access from people who want to work with Kadao (decided 2026-12-13): only tourists sign up; drivers,
   * boat operators, guides and businesses fill in this public form, and an admin calls them back, then invites them
   * or makes their account. Closed requests are deleted after 90 days (partnerLeads.purgeClosed).
   */
  partnerLeads: defineTable({
    tenantId: v.id("tenants"),
    kind: v.union(v.literal("driver"), v.literal("boat"), v.literal("guide"), v.literal("resort"), v.literal("restaurant"), v.literal("rental"), v.literal("entertainment"), v.literal("other")),
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    businessName: v.optional(v.string()),
    message: v.string(),
    status: v.union(v.literal("new"), v.literal("contacted"), v.literal("invited"), v.literal("account_created"), v.literal("declined"), v.literal("spam")),
    /** Set when the invite email to this person bounced (Resend's report). */
    inviteBounced: v.optional(v.boolean()),
    /** The newest invite sent for this request: only its expiry moves the request back. */
    lastInviteId: v.optional(v.id("accountInvites")),
    /** The admin's notes: what was agreed on the phone, why it was declined. */
    note: v.optional(v.string()),
    handledBy: v.optional(v.id("profiles")),
    handledAt: v.optional(v.number()),
    submittedAt: v.number(),
  })
    .index("by_tenantId_and_status_and_submittedAt", ["tenantId", "status", "submittedAt"])
    .index("by_tenantId_and_phone", ["tenantId", "phone"])
    .index("by_tenantId_and_email", ["tenantId", "email"])
    .index("by_tenantId_and_submittedAt", ["tenantId", "submittedAt"]),

  /** Weekend guide delivery and separately confirmed marketing preferences. */
  weekendGuideLeads: defineTable({
    tenantId: v.id("tenants"),
    email: v.string(),
    token: v.string(),
    sentAt: v.number(),
    expiresAt: v.number(),
    marketingRequestedAt: v.optional(v.number()),
    marketingConfirmedAt: v.optional(v.number()),
    attributionExpiresAt: v.optional(v.number()),
    source: v.optional(v.string()),
    medium: v.optional(v.string()),
    campaign: v.optional(v.string()),
  }).index("by_tenantId_and_email", ["tenantId", "email"])
    .index("by_tenantId_and_sentAt", ["tenantId", "sentAt"])
    .index("by_token", ["token"]).index("by_expiresAt", ["expiresAt"])
    .index("by_attributionExpiresAt", ["attributionExpiresAt"]),

  /**
   * "Notify me" for services that are coming soon (decided 2026-12-14): an email and consent, confirmed by a link
   * (unconfirmed rows go after 7 days). Each confirmed address gets one email when the service opens, then is
   * deleted; any row is deleted after 12 months (serviceWaitlist.purge). Admins only ever see counts.
   */
  serviceWaitlist: defineTable({
    tenantId: v.id("tenants"),
    service: v.union(v.literal("rentals"), v.literal("entertainment")),
    email: v.string(),
    /** Secret in the confirm and remove links. */
    token: v.string(),
    confirmedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_tenantId_and_service_and_email", ["tenantId", "service", "email"])
    .index("by_tenantId_and_service_and_confirmedAt", ["tenantId", "service", "confirmedAt"])
    .index("by_createdAt", ["createdAt"]),

  /**
   * Guides and drivers listed by the super admin without a Kadao account (decided 2026-12-17, freePeople.ts).
   * A driver's contacts are for staff only.
   */
  freePeople: defineTable({
    tenantId: v.id("tenants"),
    kind: v.union(v.literal("guide"), v.literal("driver")),
    name: v.string(),
    description: v.string(),
    photoId: v.optional(v.id("_storage")),
    /** Guides. */
    specialties: v.array(v.string()),
    /** Guides: the LGU certificate, when they have one. */
    certificate: v.union(v.object({ number: v.string(), expiresOn: v.string() }), v.null()),
    /** Drivers. */
    vehicle: v.optional(v.union(v.literal("tricycle"), v.literal("boat"), v.literal("car"), v.literal("van"))),
    seats: v.optional(v.number()),
    contacts: v.object({ phone: v.optional(v.string()), facebook: v.optional(v.string()), instagram: v.optional(v.string()), website: v.optional(v.string()) }),
    visible: v.boolean(),
    /** When staff recorded that the person agreed to be listed. */
    agreedAt: v.number(),
  }).index("by_tenantId_and_kind", ["tenantId", "kind"]),

  /** A super admin pressed "Send launch email": the hourly job emails the confirmed list in batches. */
  waitlistLaunches: defineTable({
    tenantId: v.id("tenants"),
    service: v.union(v.literal("rentals"), v.literal("entertainment")),
    startedAt: v.number(),
    startedBy: v.id("profiles"),
    sent: v.number(),
    doneAt: v.optional(v.number()),
  }).index("by_tenantId_and_service", ["tenantId", "service"]).index("by_doneAt", ["doneAt"]),

  /**
   * Public blog (decided 2026-12-14): posts admins write about Bolinao. The text lives in blogBodies so lists of
   * posts read only these small rows.
   */
  blogPosts: defineTable({
    tenantId: v.id("tenants"),
    slug: v.string(),
    title: v.string(),
    excerpt: v.string(),
    tags: v.array(v.string()),
    featured: v.boolean(),
    status: v.union(v.literal("draft"), v.literal("published")),
    coverId: v.optional(v.id("_storage")),
    coverAlt: v.optional(v.string()),
    /** Photos used inside the text (`![caption](image:<id>)`), deleted with the post or when taken out. */
    imageIds: v.optional(v.array(v.id("_storage"))),
    /** Where the facts come from, shown under the post. */
    sources: v.array(v.object({ label: v.string(), url: v.string() })),
    readMinutes: v.number(),
    publishedAt: v.optional(v.number()),
    updatedAt: v.number(),
    authorId: v.union(v.id("profiles"), v.null()),
  })
    .index("by_tenantId_and_slug", ["tenantId", "slug"])
    .index("by_tenantId_and_status_and_publishedAt", ["tenantId", "status", "publishedAt"])
    .index("by_tenantId_and_updatedAt", ["tenantId", "updatedAt"]),

  blogBodies: defineTable({ postId: v.id("blogPosts"), body: v.string() }).index("by_postId", ["postId"]),

  /** Append-only audit log. */
  auditLog: defineTable({
    tenantId: v.id("tenants"),
    actorId: v.union(v.id("profiles"), v.null()),
    action: v.string(),
    entity: v.string(),
    entityId: v.string(),
    detail: v.string(),
  }).index("by_tenantId", ["tenantId"]),
});
