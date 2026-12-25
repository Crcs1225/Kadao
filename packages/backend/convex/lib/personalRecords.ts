import { RETENTION_DAYS } from "@kadao/core";

import type { Doc, TableNames } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { deleteApplicationsOf } from "../partners";
import { deleteBugReportsOf } from "./bugReports";
import { VEHICLE_DESCRIPTION } from "./driverDetails";
import { deletePaperFile } from "./papers";
import { deleteSpotPhotosOf } from "./spotPhotos";
import { TABLE_RULES } from "./tableRules";

/**
 * What "Download my data" gives and what "Delete my account" does, for every table that belongs to a person (the ones
 * with a `subject` in tableRules.ts; tableRules.test.ts checks none is missing). A plain sentence instead of a function
 * says why there is nothing to do. The privacy and delete-account pages (legal-pages.tsx) say the same.
 */
type Row = Record<string, unknown>;
type Me = Doc<"profiles">;
type PersonalRecord = {
  download: { section: string; read: (ctx: QueryCtx, me: Me) => Promise<Row[]> } | string;
  erase: ((ctx: MutationCtx, me: Me) => Promise<unknown>) | string;
};

/** Newest records per section. */
const ROWS = 500;
const FAVORITE_KINDS = ["stay", "restaurant", "dish", "tour", "guide"] as const;

const HIDDEN = new Set([
  // Whose row it is (theirs), the town, and internal links.
  "tenantId", "touristId", "profileId", "authorId", "reporterId", "senderId", "acceptedBy", "userId",
  // Secrets, security counters and technical fields.
  "clerkTokenIdentifier", "uploadBudget", "riderToken", "qrSecret", "token", "requestHash", "tripCodeFailures", "tripCodeLockedUntil", "clientEventId", "clerkInvitationId",
  // Other people: which drivers were tried, where the driver or rider was.
  "notDriverIds", "riderLocation", "noShowLocation",
  // Which reminders the jobs already sent, and failed code attempts.
  "permitNotice", "papersReminder", "expiryNotifiedOn", "notice", "terminalCodeAttempts",
  // Files are counted instead (see `photoCount`).
  "photoId", "photoIds", "photos", "proofId", "fileId", "files", "gallery", "profilePhotoId", "permitFileId",
]);
/** Fields that name the staff member or partner who acted, from the table's own rule ("decision.by" → by, inside decision). */
const actorFields = (table: TableNames) => new Set(TABLE_RULES[table].actor ?? []);

function clean(value: unknown, actors: ReadonlySet<string>, path: string): unknown {
  if (Array.isArray(value)) return value.map((item) => clean(item, actors, path));
  if (value === null || typeof value !== "object") return value;
  const out: Row = {};
  for (const [key, inner] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key;
    if (HIDDEN.has(key) || actors.has(at)) continue;
    // Only the last digits of a payout account are written in the file.
    out[key] = key === "accountNumber" && typeof inner === "string" ? `••••${inner.slice(-4)}` : clean(inner, actors, at);
  }
  return out;
}

/** A record as its owner may see it: no internal links, secrets, or other people's details. */
function shown(table: TableNames, doc: Row & { _id: string; _creationTime: number }): Row {
  const { _id, _creationTime, ...fields } = doc;
  const files = fields.photoIds ?? fields.photos ?? fields.files;
  return {
    id: _id, createdAt: new Date(_creationTime).toISOString(),
    ...(clean(fields, actorFields(table), "") as Row),
    ...(Array.isArray(files) ? { photoCount: files.length } : {}),
  };
}

const section = <T extends TableNames>(table: T, name: string, read: (ctx: QueryCtx, me: Me) => Promise<Doc<T>[]>, change: (row: Row) => Row = (row) => row) => ({
  section: name,
  read: async (ctx: QueryCtx, me: Me) => (await read(ctx, me)).map((doc) => change(shown(table, doc as unknown as Row & { _id: string; _creationTime: number }))),
});
/** For what staff marked for themselves. */
const without = (...keys: string[]) => (row: Row) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
/** For records shared with a customer: only the fields about the partner's own work. */
const only = (...keys: string[]) => (row: Row) => Object.fromEntries(Object.entries(row).filter(([key]) => key === "id" || key === "createdAt" || keys.includes(key)));

const myDriver = (ctx: QueryCtx, me: Me) => ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
const myGuide = (ctx: QueryCtx, me: Me) => ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
const myResorts = (ctx: QueryCtx, me: Me) => ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).take(20);
const myRestaurants = (ctx: QueryCtx, me: Me) => ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).take(20);
/** The person's places and guide page: what payouts, deductions and strikes are recorded against. */
async function myBusinesses(ctx: QueryCtx, me: Me) {
  const [guide, resorts, restaurants] = await Promise.all([myGuide(ctx, me), myResorts(ctx, me), myRestaurants(ctx, me)]);
  return [...(guide ? [guide] : []), ...resorts, ...restaurants].map((doc) => doc._id);
}
const each = async <I, T>(ids: I[], read: (id: I) => Promise<T[]>) => (await Promise.all(ids.map(read))).flat();

const STAFF_CLOSE = "A place with an owner is closed by staff first: the role stays, and with it the account, until it is handed over (adminUsers.setRoles).";
const MONEY = "A payment record: kept, without the name, for tax and accounting.";

export const PERSONAL_RECORDS: Partial<Record<TableNames, PersonalRecord>> = {
  // ── account ──
  accountInvites: {
    download: section("accountInvites", "invitations", (ctx, me) => ctx.db.query("accountInvites").withIndex("by_acceptedBy_and_role_and_status", (q) => q.eq("acceptedBy", me._id)).take(ROWS), without("leadId", "clerkRevocation")),
    erase: async (ctx, me) => {
      for (const i of await ctx.db.query("accountInvites").withIndex("by_acceptedBy_and_role_and_status", (q) => q.eq("acceptedBy", me._id)).take(ROWS)) {
        if (i.email) await ctx.db.patch("accountInvites", i._id, { email: undefined });
      }
    },
  },
  accountRequests: {
    download: section("accountRequests", "requestsToKadao", (ctx, me) => ctx.db.query("accountRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: async (ctx, me) => {
      for (const r of await ctx.db.query("accountRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(ROWS)) await ctx.db.delete("accountRequests", r._id);
    },
  },
  pushTokens: {
    download: "A technical address of the phone, of no use to the person.",
    erase: async (ctx, me) => {
      for (const token of await ctx.db.query("pushTokens").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(100)) await ctx.db.delete("pushTokens", token._id);
    },
  },
  notifications: {
    download: section("notifications", "notifications", (ctx, me) => ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: async (ctx, me) => {
      for (const n of await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(1000)) await ctx.db.delete("notifications", n._id);
    },
  },
  favorites: {
    download: section("favorites", "favorites", async (ctx, me) => (await Promise.all(FAVORITE_KINDS.map((kind) =>
      ctx.db.query("favorites").withIndex("by_profileId_and_kind", (q) => q.eq("profileId", me._id).eq("kind", kind)).take(ROWS)))).flat()),
    erase: async (ctx, me) => {
      for (const kind of FAVORITE_KINDS) {
        for (const f of await ctx.db.query("favorites").withIndex("by_profileId_and_kind", (q) => q.eq("profileId", me._id).eq("kind", kind)).take(ROWS)) await ctx.db.delete("favorites", f._id);
      }
    },
  },
  shareCodes: {
    download: section("shareCodes", "shareCode", (ctx, me) => ctx.db.query("shareCodes").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(5)),
    // Links they shared still open, credited to no one.
    erase: async (ctx, me) => {
      for (const c of await ctx.db.query("shareCodes").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(5)) await ctx.db.delete("shareCodes", c._id);
    },
  },
  shareVisits: {
    download: "Visits by other people: sharers never see who opened their link.",
    erase: `Only the id of the deleted account, and the row goes after ${RETENTION_DAYS.shareVisits} days.`,
  },
  mediaUploads: { download: "A file on its way to a record, for a day at most.", erase: "The file is deleted within a day." },

  // ── rides ──
  bookings: {
    download: section("bookings", "rides", (ctx, me) => ctx.db.query("bookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: MONEY,
  },
  rideRequests: {
    download: section("rideRequests", "savedRides", (ctx, me) => ctx.db.query("rideRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: async (ctx, me) => {
      for (const r of await ctx.db.query("rideRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(ROWS)) await ctx.db.delete("rideRequests", r._id);
    },
  },
  liveTouristLocations: { download: "A live position, deleted when the trip ends.", erase: "Deleted when the trip ends; an account cannot be deleted during a trip." },
  reviews: {
    download: section("reviews", "rideReviews", (ctx, me) => ctx.db.query("reviews").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: "The rating and words stay, without the name.",
  },
  reports: {
    download: section("reports", "tripReports", (ctx, me) => ctx.db.query("reports").withIndex("by_reporterId_and_driverId_and_serious", (q) => q.eq("reporterId", me._id)).take(ROWS), without("confirmed")),
    erase: "A safety record: kept, without the name.",
  },
  sosEvents: {
    download: section("sosEvents", "sosAlerts", (ctx, me) => ctx.db.query("sosEvents").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: `A safety record: the place is deleted after ${RETENTION_DAYS.sosLocations} days.`,
  },

  // ── stays, food, guides ──
  resortBookings: {
    download: section("resortBookings", "stays", (ctx, me) => ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    // The booking stays; the contact details copied onto it go.
    erase: async (ctx, me) => {
      for (const s of await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).take(1000)) {
        if (s.contact) await ctx.db.patch("resortBookings", s._id, { contact: undefined });
      }
    },
  },
  stayReviews: {
    download: section("stayReviews", "stayReviews", (ctx, me) => ctx.db.query("stayReviews").withIndex("by_authorId", (q) => q.eq("authorId", me._id)).order("desc").take(ROWS)),
    // The rating and words stay, without the name; the photos may show the person.
    erase: async (ctx, me) => {
      for (const r of await ctx.db.query("stayReviews").withIndex("by_authorId", (q) => q.eq("authorId", me._id)).take(1000)) {
        if (!r.photos.length) continue;
        for (const id of r.photos) await ctx.storage.delete(id);
        await ctx.db.patch("stayReviews", r._id, { photos: [] });
      }
    },
  },
  stayRefundRequests: {
    download: section("stayRefundRequests", "stayRefundRequests", (ctx, me) => ctx.db.query("stayRefundRequests").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: MONEY,
  },
  restaurantOrders: {
    download: section("restaurantOrders", "restaurantOrders", (ctx, me) => ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: async (ctx, me) => {
      for (const o of await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).take(1000)) {
        if (o.deliveryAddress || o.deliveryPin) await ctx.db.patch("restaurantOrders", o._id, { deliveryAddress: undefined, deliveryPin: undefined });
      }
    },
  },
  restaurantEvents: {
    download: section("restaurantEvents", "restaurantEvents", (ctx, me) => ctx.db.query("restaurantEvents").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: MONEY,
  },
  restaurantClaims: {
    download: section("restaurantClaims", "refundClaims", (ctx, me) => ctx.db.query("restaurantClaims").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: `A refund case: kept, without the name; its photos go ${RETENTION_DAYS.claimPhotos} days after it ends.`,
  },
  guideBookings: {
    download: section("guideBookings", "guideBookings", (ctx, me) => ctx.db.query("guideBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: MONEY,
  },
  guideReviews: {
    download: section("guideReviews", "guideReviews", (ctx, me) => ctx.db.query("guideReviews").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: "The rating and words stay, without the name.",
  },
  checkIns: {
    download: section("checkIns", "checkIns", (ctx, me) => ctx.db.query("checkIns").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(ROWS)),
    erase: "Part of the booking record.",
  },
  spotPhotos: {
    download: section("spotPhotos", "visitorPhotos", (ctx, me) => ctx.db.query("spotPhotos").withIndex("by_authorId", (q) => q.eq("authorId", me._id)).order("desc").take(ROWS)),
    erase: (ctx, me) => deleteSpotPhotosOf(ctx, me._id),
  },
  listingInquiries: {
    // `note` is the staff's own; the rest is what the person wrote and answered.
    download: section("listingInquiries", "inquiries", (ctx, me) => ctx.db.query("listingInquiries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS), without("note", "inSummary")),
    erase: async (ctx, me) => {
      for (const i of await ctx.db.query("listingInquiries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(1000)) await ctx.db.delete("listingInquiries", i._id);
    },
  },

  // ── chat and problem reports ──
  chatMessages: {
    // Only what they wrote: the other side's words are the other person's data.
    download: section("chatMessages", "chatMessagesSent", (ctx, me) => ctx.db.query("chatMessages").withIndex("by_senderId", (q) => q.eq("senderId", me._id)).order("desc").take(ROWS)),
    erase: `Deleted after ${RETENTION_DAYS.chatMessages} days.`,
  },
  chatReads: {
    download: "Only the time a chat was last opened.",
    erase: async (ctx, me) => {
      for (const r of await ctx.db.query("chatReads").withIndex("by_profileId_and_readAt", (q) => q.eq("profileId", me._id)).take(1000)) await ctx.db.delete("chatReads", r._id);
    },
  },
  chatBlocks: {
    download: "It names another person.",
    erase: async (ctx, me) => {
      for (const b of await ctx.db.query("chatBlocks").withIndex("by_blockerId_and_blockedId", (q) => q.eq("blockerId", me._id)).take(ROWS)) await ctx.db.delete("chatBlocks", b._id);
      for (const b of await ctx.db.query("chatBlocks").withIndex("by_blockedId", (q) => q.eq("blockedId", me._id)).take(ROWS)) await ctx.db.delete("chatBlocks", b._id);
    },
  },
  chatReports: {
    download: section("chatReports", "chatReports", (ctx, me) => ctx.db.query("chatReports").withIndex("by_reporterId", (q) => q.eq("reporterId", me._id)).order("desc").take(ROWS), without("resolution")),
    erase: "A safety record: kept, without the name.",
  },
  bugReports: {
    download: section("bugReports", "problemReports", (ctx, me) => ctx.db.query("bugReports").withIndex("by_reporterId", (q) => q.eq("reporterId", me._id)).order("desc").take(ROWS)),
    erase: (ctx, me) => deleteBugReportsOf(ctx, me._id),
  },

  // ── money ──
  ledgerEntries: {
    download: section("ledgerEntries", "creditEntries", (ctx, me) => ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: MONEY,
  },
  payments: {
    download: section("payments", "ridePayments", (ctx, me) => ctx.db.query("payments").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: MONEY,
  },
  gatewayCharges: {
    // How the money was split is between Kadao and the partner.
    download: section("gatewayCharges", "bookingPayments", (ctx, me) => ctx.db.query("gatewayCharges").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS), without("businessShare", "payoutId")),
    erase: MONEY,
  },
  manualPayments: {
    download: section("manualPayments", "qrPayments", (ctx, me) => ctx.db.query("manualPayments").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: MONEY,
  },
  refundTransfers: {
    download: section("refundTransfers", "refundsToWallet", (ctx, me) => ctx.db.query("refundTransfers").withIndex("by_profileId_and_status", (q) => q.eq("profileId", me._id)).take(ROWS)),
    erase: MONEY,
  },
  refundRequests: {
    download: section("refundRequests", "cashOuts", (ctx, me) => ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS), without("flagged")),
    erase: "A payment record. The payout name and number stay until the accountant confirms they can go (deepening plan, 1.3).",
  },

  // ── work on Kadao ──
  partnerApplications: {
    download: section("partnerApplications", "applications", (ctx, me) => ctx.db.query("partnerApplications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(ROWS)),
    erase: (ctx, me) => deleteApplicationsOf(ctx, me._id),
  },
  // Kadao Trusted papers go in me.deleteAccount, with the listing they belong to.
  partnerPapers: {
    download: section("partnerPapers", "trustedPapers", async (ctx, me) => {
      const driver = await myDriver(ctx, me);
      return await each<string, Doc<"partnerPapers">>([...(driver ? [driver._id] : []), ...await myBusinesses(ctx, me)], (id) =>
        ctx.db.query("partnerPapers").withIndex("by_listingId_and_status", (q) => q.eq("listingId", id)).take(100));
    }),
    erase: "Deleted with the listing's papers (me.deleteAccount).",
  },
  // Someone who no longer drives or guides (staff took the role away) deletes the account like a customer. The row stays
  // for past trips and pay; what identifies the person goes. The payout account waits for the accountant, as cash-outs do.
  drivers: {
    download: section("drivers", "driverProfile", async (ctx, me) => { const d = await myDriver(ctx, me); return d ? [d] : []; }),
    erase: async (ctx, me) => {
      const d = await myDriver(ctx, me);
      if (!d) return;
      // The account photo is deleted with the profile; this one is there only when staff added it.
      if (d.photoId !== me.photoId) await deletePaperFile(ctx, d.photoId);
      await ctx.db.patch("drivers", d._id, {
        status: "suspended", plate: "", vehicleDescription: VEHICLE_DESCRIPTION[d.vehicle],
        licenseNo: undefined, registrationNo: undefined, todaMemberNo: undefined, papers: undefined, papersReminder: undefined, photoId: undefined, demoPortrait: undefined,
      });
    },
  },
  guides: {
    download: section("guides", "guideProfile", async (ctx, me) => { const g = await myGuide(ctx, me); return g ? [g] : []; }),
    erase: async (ctx, me) => {
      const g = await myGuide(ctx, me);
      if (g) await ctx.db.patch("guides", g._id, { status: "suspended", visible: false, bio: "", specialties: [], certificate: null, certificateUnchecked: undefined, expiryNotifiedOn: undefined });
    },
  },
  resorts: { download: section("resorts", "resorts", myResorts), erase: STAFF_CLOSE },
  restaurants: { download: section("restaurants", "restaurants", myRestaurants), erase: STAFF_CLOSE },
};

/**
 * Work on Kadao: records about a partner that name their driver, guide or place row instead of the person. Customers
 * stay out of them (no names, contacts, notes or places they were picked up).
 */
const WORK = [
  section("bookings", "tripsDriven", async (ctx, me) => {
    const driver = await myDriver(ctx, me);
    return driver ? await ctx.db.query("bookings").withIndex("by_driverId", (q) => q.eq("driverId", driver._id)).order("desc").take(ROWS) : [];
  }, (row) => ({ ...only("kind", "status", "pickupAt", "destinationSlug", "arrivedAt", "finishedAt", "lateCancel")(row), driverShare: (row.quote as Doc<"bookings">["quote"]).driverShare })),
  section("reviews", "driverRatings", async (ctx, me) => {
    const driver = await myDriver(ctx, me);
    return driver ? await ctx.db.query("reviews").withIndex("by_driverId", (q) => q.eq("driverId", driver._id)).order("desc").take(ROWS) : [];
  }, only("rating", "comment")),
  section("driverSettlements", "driverPayouts", async (ctx, me) => {
    const driver = await myDriver(ctx, me);
    return driver ? await ctx.db.query("driverSettlements").withIndex("by_driverId", (q) => q.eq("driverId", driver._id)).order("desc").take(ROWS) : [];
  }),
  section("tripEvents", "missedTrips", async (ctx, me) => {
    const driver = await myDriver(ctx, me);
    return driver ? await each(["driver_cancelled", "driver_late"] as const, (type) => ctx.db.query("tripEvents").withIndex("by_tenantId_and_driverId_and_type_and_occurredAt", (q) =>
      q.eq("tenantId", driver.tenantId).eq("driverId", driver._id).eq("type", type)).order("desc").take(ROWS)) : [];
  }, only("type", "occurredAt")),
  section("guideBookings", "toursGuided", async (ctx, me) => {
    const guide = await myGuide(ctx, me);
    return guide ? await ctx.db.query("guideBookings").withIndex("by_guideId_and_status", (q) => q.eq("guideId", guide._id)).take(ROWS) : [];
  }, only("date", "startTime", "groupSize", "request", "quote", "status", "itinerary", "fee")),
  section("guideReviews", "guideRatings", async (ctx, me) => {
    const guide = await myGuide(ctx, me);
    return guide ? await ctx.db.query("guideReviews").withIndex("by_guideId", (q) => q.eq("guideId", guide._id)).order("desc").take(ROWS) : [];
  }, only("rating", "comment", "reply")),
  section("resortBookings", "staysHosted", async (ctx, me) => await each(await myResorts(ctx, me), (r) =>
    ctx.db.query("resortBookings").withIndex("by_resortId_and_checkIn", (q) => q.eq("resortId", r._id)).order("desc").take(ROWS)),
  only("checkIn", "checkOut", "guests", "stayPrice", "stayQuote", "reply", "status", "confirmedAt", "checkedInAt", "completedAt", "closed")),
  section("stayReviews", "placeRatings", async (ctx, me) => await each(await myResorts(ctx, me), (r) =>
    ctx.db.query("stayReviews").withIndex("by_resortId_and_status", (q) => q.eq("resortId", r._id).eq("status", "approved")).order("desc").take(ROWS)), only("rating", "comment", "reply", "repliedAt")),
  section("restaurantOrders", "ordersServed", async (ctx, me) => await each(await myRestaurants(ctx, me), (r) =>
    ctx.db.query("restaurantOrders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).order("desc").take(ROWS)),
  only("date", "time", "pax", "items", "quote", "fulfillment", "status", "phaseAt", "declineReason", "cancelledBy")),
  section("restaurantEvents", "eventsHosted", async (ctx, me) => await each(await myRestaurants(ctx, me), (r) =>
    ctx.db.query("restaurantEvents").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).order("desc").take(ROWS)),
  only("date", "time", "guests", "status", "reply", "deposit", "completedAt", "cancelledBy")),
  section("restaurantClaims", "claimsAnswered", async (ctx, me) => await each(await myRestaurants(ctx, me), (r) =>
    ctx.db.query("restaurantClaims").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).order("desc").take(ROWS)), only("reason", "amount", "status", "answer")),
  section("businessPayouts", "businessPayouts", async (ctx, me) => await each(await myBusinesses(ctx, me), (id) =>
    ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", id)).order("desc").take(ROWS)), without("sequence", "runningTotals")),
  section("businessDeductions", "businessDeductions", async (ctx, me) => await each(await myBusinesses(ctx, me), (id) =>
    ctx.db.query("businessDeductions").withIndex("by_businessId", (q) => q.eq("business.id", id)).order("desc").take(ROWS))),
  section("partnerStrikes", "missedBookings", async (ctx, me) => await each(await myBusinesses(ctx, me), (id) =>
    ctx.db.query("partnerStrikes").withIndex("by_partnerId_and_occurredAt", (q) => q.eq("partner.id", id)).order("desc").take(ROWS))),
];

/** Every section of the person's download. */
export async function downloadRecords(ctx: QueryCtx, me: Me): Promise<Record<string, Row[]>> {
  const sections = Object.values(PERSONAL_RECORDS).map((r) => r.download).filter((d) => typeof d !== "string");
  sections.push(...WORK);
  return Object.fromEntries(await Promise.all(sections.map(async (d) => [d.section, await d.read(ctx, me)] as const)));
}

/** Deletes or strips the person's records; the profile itself is replaced by me.deleteAccount. */
export async function eraseRecords(ctx: MutationCtx, me: Me) {
  for (const { erase } of Object.values(PERSONAL_RECORDS)) if (typeof erase !== "string") await erase(ctx, me);
}
