import type { RetentionKey } from "@kadao/core";

import type { TableNames } from "../_generated/dataModel";

/**
 * One entry for every table: whether it holds personal data, whose, how long it is kept and what "Reset demo data"
 * does with it. A table without an entry fails the typecheck, and tableRules.test.ts fails when a field that points at
 * a person is not named here. See docs/architecture/deepening-plan-2026-12.md.
 */
export type TableRule = {
  /** What it tells about a person, in plain words; false when it holds nothing personal. */
  personal: string | false;
  /** Profile fields that say whose row it is: what a person's download and account deletion must cover. */
  subject?: readonly string[];
  /** Profile fields that only say which staff member (or partner) acted on the row. */
  actor?: readonly string[];
  /** The scheduled deletions that apply (days in core RETENTION_DAYS). None: kept until something else deletes it. */
  keep?: readonly RetentionKey[];
  /**
   * clear: deleted with the reset. clearLater: logs that can be long, deleted in batches just after, so the reset stays
   * within one transaction. keep: outlives the reset.
   */
  demoReset: "clear" | "clearLater" | "keep";
};

const clear = (personal: string | false, more: Omit<TableRule, "personal" | "demoReset"> = {}): TableRule => ({ personal, demoReset: "clear", ...more });
const clearLater = (personal: string | false, more: Omit<TableRule, "personal" | "demoReset"> = {}): TableRule => ({ personal, demoReset: "clearLater", ...more });
const keep = (personal: string | false, more: Omit<TableRule, "personal" | "demoReset"> = {}): TableRule => ({ personal, demoReset: "keep", ...more });

export const TABLE_RULES: Record<TableNames, TableRule> = {
  // ── accounts ──
  /** Sign-ins: the demo logins keep working after a reset. */
  users: keep("The sign-in"),
  profiles: clear("Name, mobile, birthday, address, emergency contact, photo"),
  accountInvites: clear("The invited person's email", { subject: ["acceptedBy"], actor: ["actorId"] }),
  accountRequests: clear("What the person asked Kadao to change", { subject: ["profileId"] }),
  pushTokens: clear("The person's phone, for alerts", { subject: ["profileId"] }),
  notifications: clear("Messages to the person", { subject: ["profileId"] }),
  favorites: clear("What the person saved", { subject: ["profileId"] }),
  shareCodes: clear("The person's share code", { subject: ["profileId"] }),
  /** Files waiting to be attached: each row deletes its file within a day, so the rows must outlive the reset. */
  mediaUploads: keep("Files the person is sending", { subject: ["profileId"] }),
  idempotencyKeys: clearLater(false),
  botPasses: clear(false),

  // ── rides ──
  bookings: clear("Trips, pick-up and drop-off points", { subject: ["touristId"] }),
  offers: clear("Rides offered to a driver", { actor: ["acceptedByDispatcherId"] }),
  tripEvents: clear("What a driver did on a trip"),
  queues: clear("A driver's place in the queue"),
  liveTripLocations: clear("A driver's live position"),
  liveTouristLocations: clear("A tourist's live position", { subject: ["profileId"] }),
  rideRequests: clear("Rides the person saved", { subject: ["profileId"], keep: ["savedRides", "remindedRides"] }),
  reviews: clear("The tourist's review of a trip", { subject: ["touristId"] }),
  reports: clear("Problems on a trip, with photos", { subject: ["reporterId"] }),
  sosEvents: clear("An SOS and where it was pressed", { subject: ["profileId"], keep: ["sosLocations"] }),
  drivers: clear("A driver's license, vehicle, papers and photo", { subject: ["profileId"], actor: ["papers.checkedBy"] }),
  freePeople: clear("Name, photo and contacts of a free-listed guide or driver"),

  // ── stays, food, guides ──
  resorts: clear("The owner, the business contacts and the permit", { subject: ["ownerId"], actor: ["payoutsPaused.by"], keep: ["expiredPapers"] }),
  resortBookings: clear("Stays, contact details and messages", { subject: ["touristId"] }),
  stayReviews: clear("The guest's review, with photos", { subject: ["authorId"] }),
  stayRefundRequests: clear("Why a guest asked for the deposit back", { subject: ["touristId"], actor: ["decidedBy"] }),
  restaurants: clear("The owner, the business contacts and the permit", { subject: ["ownerId"], actor: ["payoutsPaused.by"], keep: ["expiredPapers"] }),
  restaurantOrders: clear("Orders and the delivery address", { subject: ["touristId"] }),
  restaurantRiders: clear("A rider's name, mobile, plate and photo"),
  liveRiderLocations: clear("A rider's live position"),
  restaurantEvents: clear("Event inquiries", { subject: ["touristId"] }),
  restaurantClaims: clear("Refund claims, with photos", { subject: ["touristId"], actor: ["decision.by"], keep: ["claimPhotos"] }),
  guides: clear("A guide's profile and certificate", { subject: ["profileId"], actor: ["payoutsPaused.by"] }),
  guideDays: clear("The days a guide works"),
  guideBookings: clear("Tours booked with a guide", { subject: ["touristId"] }),
  guideReviews: clear("The tourist's review of a guide", { subject: ["touristId"] }),
  checkIns: clear("When the customer arrived and finished", { subject: ["touristId"], actor: ["scannedBy", "finishedBy"] }),
  spotPhotos: clear("Photos a visitor shared", { subject: ["authorId"] }),
  partnerStrikes: clear("Bookings a partner cancelled or did not answer", { actor: ["excused.by"] }),
  partnerPapers: clear("Kadao Trusted papers", { subject: ["sentBy"], actor: ["decidedBy"], keep: ["expiredPapers"] }),
  partnerApplications: clear("Applications and their papers", { subject: ["profileId"], actor: ["decidedBy"], keep: ["closedApplications"] }),

  // ── chat and problem reports ──
  chatMessages: clear("Booking chat", { subject: ["senderId"], keep: ["chatMessages"] }),
  chatReads: clear("How far the person read a chat", { subject: ["profileId"] }),
  chatBlocks: clear("Who the person blocked", { subject: ["blockerId", "blockedId"] }),
  chatReports: clear("Chats the person reported", { subject: ["reporterId"], actor: ["closedBy"] }),
  bugReports: clear("Problems with the app, with screenshots", { subject: ["reporterId"], keep: ["closedBugReports"] }),

  // ── money ──
  payments: clear("Payments", { subject: ["profileId"] }),
  gatewayCharges: clear("Payments", { subject: ["profileId"] }),
  manualPayments: clear("QR payments, with the screenshot", { subject: ["profileId"], actor: ["reviewedBy"] }),
  refundTransfers: clear("Refunds sent to a wallet", { subject: ["profileId"], actor: ["sentBy"] }),
  refundRequests: clear("Cash-outs, with the payout name and number", { subject: ["profileId"], actor: ["decidedBy"] }),
  ledgerEntries: clear("Kadao credit", { subject: ["profileId"] }),
  driverSettlements: clear("What a driver was paid", { actor: ["sentBy"] }),
  businessPayouts: clear("What a partner was paid", { actor: ["sentBy"] }),
  businessDeductions: clear("What a partner owes Kadao", { actor: ["paidDirect.by"] }),

  // ── people without an account ──
  listingInquiries: clear("Name, contact and message sent to a place", { subject: ["profileId"], actor: ["handledBy"], keep: ["listingInquiries"] }),
  partnerLeads: clear("Name and contacts of someone who wants to work with Kadao", { actor: ["handledBy"], keep: ["closedAccessRequests", "spamAccessRequests"] }),
  weekendGuideLeads: clear("Email for the Weekend Guide", { keep: ["weekendGuide", "weekendGuideUpdates"] }),
  serviceWaitlist: clear("Email for \"Notify me\"", { keep: ["waitlist", "unconfirmedWaitlist"] }),
  emailLog: clearLater("Address and subject of emails Kadao sent", { keep: ["sentEmails"] }),
  /** Anonymous: a random browser id. A share visit also names whose link it was. */
  listingLeads: clearLater(false, { keep: ["listingLeads"] }),
  shareVisits: clearLater("Whose shared link was opened", { subject: ["sharerId"], keep: ["shareVisits"] }),

  // ── the town, its prices and its places ──
  tenants: clear(false),
  settingsVersions: clear(false),
  destinations: clear(false),
  terminals: clear(false),
  tours: clear(false),
  rideCatalogPlaces: clear(false),
  fareTables: clear(false, { actor: ["approvedBy"] }),
  rideRates: clear(false, { actor: ["publishedBy"] }),
  feeSchedules: clear(false, { actor: ["proposedBy", "decidedBy"] }),
  pricingChangeRequests: clear(false, { actor: ["actorId"] }),
  rooms: clear(false),
  roomClosures: clear(false),
  menuItems: clear(false),
  guideCalendarClock: clear(false),

  // ── counts, records and the blog ──
  auditLog: clear("What staff and people did", { actor: ["actorId"] }),
  opsAlerts: clear(false),
  waitlistLaunches: clear(false, { actor: ["startedBy"] }),
  trafficDays: clearLater(false, { keep: ["trafficDays"] }),
  listingLeadDays: clearLater(false),
  dailyCounters: clearLater(false),
  /** Emails really sent count against the provider's limits, whatever happens to the demo. */
  emailUsage: keep(false),
  emailBudget: keep(false),
  /** Written by people, not by the seed. */
  blogPosts: keep(false, { actor: ["authorId"] }),
  blogBodies: keep(false),
};

export const tablesFor = (reset: TableRule["demoReset"]) =>
  (Object.keys(TABLE_RULES) as TableNames[]).filter((table) => TABLE_RULES[table].demoReset === reset);
