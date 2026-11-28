import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Every table carries `tenantId` (a municipality). Money is integer centavos (v.number()).
 * Dates that are tenant-local calendar days are "YYYY-MM-DD" strings; instants are ms since epoch.
 */

export const role = v.union(
  v.literal("tourist"),
  v.literal("driver"),
  v.literal("guide"),
  v.literal("resort"),
  v.literal("toda_dispatcher"),
  v.literal("admin"),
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
  queue: v.object({ acceptWindowSeconds: v.number(), freeSkipsPerDay: v.number() }),
  fees: v.object({
    bookingFee: v.number(),
    driverShareOfBookingFee: v.number(),
    tourServiceFee: v.number(),
    depositPercent: v.number(),
  }),
  tours: v.object({ cutoffTime: v.string(), overtimePerHour: v.number() }),
});

export default defineSchema({
  /** Convex Auth user ids. App data lives in `profiles` (linked by `userId`). */
  users: defineTable({}),

  tenants: defineTable({
    slug: v.string(),
    name: v.string(),
    timezone: v.string(),
    emergencyNumbers: v.array(v.object({ label: v.string(), number: v.string(), verified: v.boolean() })),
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
    category: v.union(v.literal("beach"), v.literal("falls"), v.literal("landmark"), v.literal("cave"), v.literal("town")),
    /** Key of a photo bundled in the mobile app (apps/mobile/assets/spots). */
    photoKey: v.string(),
    rating: v.number(),
    reviewCount: v.number(),
    entryFee: v.union(v.number(), v.null()),
    openHours: v.string(),
    featured: v.boolean(),
    lat: v.number(),
    lng: v.number(),
  }).index("by_tenantId_and_slug", ["tenantId", "slug"]),

  /** Versioned TODA fare tables; only versions with an LGU approval ref are ever in force. */
  fareTables: defineTable({
    tenantId: v.id("tenants"),
    version: v.number(),
    effectiveFrom: v.string(),
    lguApprovalRef: v.union(v.string(), v.null()),
    entries: v.array(v.object({ destinationSlug: v.string(), destinationName: v.string(), fare: v.number() })),
  }).index("by_tenantId_and_version", ["tenantId", "version"]),

  /** App user profile. `username` links it to a Convex Auth account on first sign-in (me.ensureProfile). */
  profiles: defineTable({
    tenantId: v.id("tenants"),
    userId: v.union(v.id("users"), v.null()),
    username: v.string(),
    name: v.string(),
    phone: v.union(v.string(), v.null()),
    roles: v.array(role),
    activeRole: role,
    suspended: v.boolean(),
  })
    .index("by_userId", ["userId"])
    .index("by_username", ["username"])
    .index("by_tenantId", ["tenantId"]),

  drivers: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    todaMemberNo: v.string(),
    plate: v.string(),
    vehicle: v.union(v.literal("tricycle"), v.literal("motorbike")),
    vehicleDescription: v.string(),
    rating: v.number(),
    tripCount: v.number(),
    yearsActive: v.number(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.literal("suspended")),
    hasSmartphone: v.boolean(),
    photoId: v.optional(v.id("_storage")),
    demoPortrait: v.optional(v.boolean()),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_profileId", ["profileId"]),

  terminals: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    code: v.string(),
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
    }),
    driverId: v.union(v.id("drivers"), v.null()),
    tripCode: v.string(),
  })
    .index("by_tenantId_and_status", ["tenantId", "status"])
    .index("by_touristId", ["touristId"])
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
  })
    .index("by_bookingId", ["bookingId"])
    .index("by_bookingId_and_response", ["bookingId", "response"])
    .index("by_driverId_and_response", ["driverId", "response"]),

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
    ),
    occurredAt: v.number(),
    minutes: v.union(v.number(), v.null()),
  })
    .index("by_clientEventId", ["clientEventId"])
    .index("by_tenantId_and_driverId_and_type_and_occurredAt", ["tenantId", "driverId", "type", "occurredAt"])
    .index("by_bookingId", ["bookingId"]),

  tours: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    tag: v.union(v.string(), v.null()),
    durationHours: v.number(),
    stops: v.array(v.string()),
    price: v.number(),
    cutoffTime: v.string(),
    returnFee: v.number(),
  }).index("by_tenantId", ["tenantId"]),

  resorts: defineTable({
    tenantId: v.id("tenants"),
    ownerId: v.union(v.id("profiles"), v.null()),
    name: v.string(),
    description: v.string(),
    rating: v.number(),
    ratingCount: v.number(),
    permit: v.union(
      v.object({ status: v.union(v.literal("on_file"), v.literal("in_process")), expiresOn: v.union(v.string(), v.null()) }),
      v.null(),
    ),
  }).index("by_tenantId", ["tenantId"]),

  rooms: defineTable({
    tenantId: v.id("tenants"),
    resortId: v.id("resorts"),
    name: v.string(),
    nightlyRate: v.number(),
    capacity: v.number(),
  }).index("by_resortId", ["resortId"]),

  resortBookings: defineTable({
    tenantId: v.id("tenants"),
    resortId: v.id("resorts"),
    roomId: v.id("rooms"),
    touristId: v.id("profiles"),
    checkIn: v.string(),
    checkOut: v.string(),
    status: v.union(v.literal("requested"), v.literal("confirmed"), v.literal("declined"), v.literal("inquiry")),
    pickupBookingId: v.union(v.id("bookings"), v.null()),
  })
    .index("by_resortId_and_status", ["resortId", "status"])
    .index("by_touristId", ["touristId"]),

  reviews: defineTable({
    tenantId: v.id("tenants"),
    bookingId: v.id("bookings"),
    touristId: v.id("profiles"),
    driverId: v.id("drivers"),
    rating: v.number(),
    comment: v.string(),
  })
    .index("by_bookingId", ["bookingId"])
    .index("by_driverId", ["driverId"]),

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
  }).index("by_tenantId_and_status", ["tenantId", "status"]),

  /** Booking-fee payments. Demo uses a mock provider; Phase 1 uses the GCash/Maya aggregator (webhook). */
  payments: defineTable({
    tenantId: v.id("tenants"),
    bookingId: v.id("bookings"),
    profileId: v.id("profiles"),
    method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("credit")),
    amount: v.number(),
    creditApplied: v.number(),
    reference: v.string(),
    status: v.union(v.literal("paid"), v.literal("failed")),
  }).index("by_bookingId", ["bookingId"]),

  notifications: defineTable({
    tenantId: v.id("tenants"),
    profileId: v.id("profiles"),
    type: v.union(v.literal("booking"), v.literal("promotion"), v.literal("system")),
    title: v.string(),
    body: v.string(),
    bookingId: v.union(v.id("bookings"), v.null()),
    read: v.boolean(),
  }).index("by_profileId", ["profileId"]),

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
  }).index("by_profileId", ["profileId"]),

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
