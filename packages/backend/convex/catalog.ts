import type { Doc } from "./_generated/dataModel";
import { paginationOptsValidator } from "convex/server";
import { boatOffer, isTrusted, rankResorts, verificationTier, routeTrip } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { action, internalMutation, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { privateMediaUrl } from "./lib/privateMedia";
import { spotForCompletedRide } from "./lib/spotPhotos";
import { destinationCoordinates, ridePlaces } from "./lib/rideRoutes";
import { demoPaymentsEnabled } from "./lib/gateway";
import { localDate } from "./lib/time";
import { canBrowseService, enabledServices, operationsVersionInForce, settingsInForce, tenantBySlug } from "./lib/tenant";
import { rateCardFor, townDistance } from "./rideRates";
import { serviceAvailability } from "./schema";

const tenantArgs = { tenantSlug: v.string(), onDate: v.string() };

/** Public launch status used by the catalog and production readiness check. */
export const launchStatus = query({
  args: { tenantSlug: v.string() },
  returns: v.object({ tenantReady: v.boolean(), settingsReady: v.boolean(), faresReady: v.boolean(), demoPaymentsAvailable: v.boolean(), services: serviceAvailability }),
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", tenantSlug)).unique();
    const today = localDate(Date.now());
    // No terminal setup: the dispatch area is created on first use (private charters, 2026-12-07).
    const [settingsReady, faresReady] = tenant ? await Promise.all([
      settingsInForce(ctx, tenant, today).then(() => true, (error: unknown) => absentLaunchRecord(error, "no_settings_in_force")),
      // Private charters (2026-12-07): rides are priced from the rate card the Super Admin publishes.
      rateCardFor(ctx, tenant._id).then(({ version }) => version > 0),
    ]) : [false, false];
    return { tenantReady: tenant !== null, settingsReady, faresReady, demoPaymentsAvailable: demoPaymentsEnabled(), services: enabledServices(tenant) };
  },
});

function absentLaunchRecord(error: unknown, code: string): false {
  if (error instanceof ConvexError && typeof error.data === "object" && error.data !== null && "code" in error.data && error.data.code === code) return false;
  throw error;
}

export const ridePlacesForTenant = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides")) && !(await canBrowseService(ctx, tenant, "tours"))) return [];
    return await ridePlaces(ctx, tenant._id);
  },
});

/** Imported spots were stored with a note instead of hours: tourists see hours or nothing. */
const knownHours = (row: Doc<"destinations">) => row.openHours === "Confirm hours locally" ? "" : row.openHours;

/** Boat trips can be paid for: without settings and rates a "Book by boat" button would lead nowhere. */
async function boatsOpen(ctx: QueryCtx, tenantId: Id<"tenants">) {
  const [settings, rates] = await Promise.all([operationsVersionInForce(ctx, tenantId, localDate(Date.now())), rateCardFor(ctx, tenantId)]);
  return settings !== null && (rates.version > 0 || demoPaymentsEnabled());
}

/** Spots for the Home carousel and Explorer map. */
export const spots = query({
  args: { tenantSlug: v.string(), featuredOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    const boats = await boatsOpen(ctx, tenant._id);
    const rows = await ctx.db
      .query("destinations")
      .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id))
      .take(100);
    return (args.featuredOnly ? rows.filter((r) => r.featured) : rows).sort((a, b) => b.rating - a.rating)
      .map((row) => ({ ...row, openHours: knownHours(row), ...destinationCoordinates(tenant.slug, row), boat: boats ? boatOffer(row) : null }));
  },
});

export const spot = query({
  args: { tenantSlug: v.string(), slug: v.string() },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    const row = await ctx.db
      .query("destinations")
      .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id).eq("slug", args.slug))
      .unique();
    if (!row) return null;
    const approved = await ctx.db.query("spotPhotos").withIndex("by_destinationId_and_status", (q) =>
      q.eq("destinationId", row._id).eq("status", "approved")).order("desc").take(12);
    const visitorPhotos = (await Promise.all(approved.map(async (photo) => {
      const author = await ctx.db.get("profiles", photo.authorId);
      return photo.photoId && photo.sanitized && author && author.deletedAt === undefined ? ctx.storage.getUrl(photo.photoId) : null;
    })))
      .filter((url): url is string => url !== null);
    return { ...row, openHours: knownHours(row), ...destinationCoordinates(tenant.slug, row), visitorPhotos, boat: await boatsOpen(ctx, tenant._id) ? boatOffer(row) : null };
  },
});

/** Bundled offline in the app too; this keeps them editable by admin. Only checked numbers, except for the admin's own form (`all`). */
export const emergencyNumbers = query({
  args: { tenantSlug: v.string(), all: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    const saved = args.all ? tenant.emergencyNumbers : tenant.emergencyNumbers.filter((n) => n.verified);
    // 911 works nationwide: the SOS screen must never be empty, even before a town saves its own numbers.
    return saved.some((n) => n.number.replace(/\D/g, "") === "911") ? saved : [{ label: "National emergency", number: "911", verified: true }, ...saved];
  },
});

/** D-07: tour packages with stop names, the online service fee and the overtime rule shown before booking. */
export const tours = query({
  args: { tenantSlug: v.string(), onDate: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    // Suggested routes for half-day and whole-day rides (decided 2026-12-11): listed while rides are open.
    if (!(await canBrowseService(ctx, tenant, "rides"))) return [];
    const onDate = args.onDate ?? new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const version = await operationsVersionInForce(ctx, tenant._id, onDate);
    // Without published settings no day ride can be booked yet, but the routes are still worth seeing (the ride can be saved).
    const config = version ? (await settingsInForce(ctx, tenant, onDate, version)).config : null;
    const spots = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id)).take(100);
    const nameOf = new Map(spots.map((s) => [s.slug, s.name]));
    const boats = await boatsOpen(ctx, tenant._id);
    const rows = await ctx.db.query("tours").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).take(50);
    return rows.map((t) => ({
      ...t,
      // The cutoff is a tenant setting (admin-editable); the tour row keeps the seeded default.
      cutoffTime: config?.tours.cutoffTime ?? t.cutoffTime,
      stopNames: t.stops.map((slug) => nameOf.get(slug) ?? slug),
      /** The day ride it fits in. */
      trip: routeTrip(t.durationHours),
      /** Labelled for boats: the fixed boat price and landing (decided 2026-12-13). */
      boat: boats ? boatOffer(t) : null,
      serviceFee: config?.fees.tourServiceFee ?? 0,
      overtimePerHour: config?.tours.overtimePerHour ?? 0,
    }));
  },
});

/** Resorts ranked by verification tier, then rating, within each page. */
export const resortDirectory = query({
  args: { ...tenantArgs, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { tenantSlug, onDate, paginationOpts }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "stays"))) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id))
      .paginate({ ...paginationOpts, numItems: Math.min(30, paginationOpts.numItems), maximumRowsRead: 60, maximumBytesRead: 512 * 1024 });
    const bookingsOpen = enabledServices(tenant).stays && (await operationsVersionInForce(ctx, tenant._id, onDate)) !== null;
    // Kadao Trusted first on each page (G-08).
    const kmFromTown = await townDistance(ctx, tenant);
    const page = rankResorts(await Promise.all(result.page.map(async (resort) => ({ ...await presentResort(ctx, resort, onDate), kmFromTown: kmFromTown(resort.location), bookingsOpen }))));
    return { ...result, page };
  },
});

export const resortDirectoryIndex = query({
  args: { ...tenantArgs, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { tenantSlug, onDate, paginationOpts }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "stays"))) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id))
      .paginate({ ...paginationOpts, numItems: Math.min(100, paginationOpts.numItems), maximumRowsRead: 150, maximumBytesRead: 1024 * 1024 });
    const kmFromTown = await townDistance(ctx, tenant);
    const bookingsOpen = enabledServices(tenant).stays && (await operationsVersionInForce(ctx, tenant._id, onDate)) !== null;
    const page = await Promise.all(result.page.map(async (resort) => ({
      _id: resort._id, name: resort.name, description: resort.description, kmFromTown: kmFromTown(resort.location),
      bookable: bookingsOpen && await resortOwnerCanBook(ctx, resort),
    })));
    return { ...result, page };
  },
});

export const resortDirectoryCards = query({
  args: { ...tenantArgs, resortIds: v.array(v.id("resorts")) },
  handler: async (ctx, { tenantSlug, onDate, resortIds }) => {
    if (resortIds.length > 20) throw new ConvexError({ code: "invalid_details" });
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "stays"))) return [];
    const bookingsOpen = enabledServices(tenant).stays && (await operationsVersionInForce(ctx, tenant._id, onDate)) !== null;
    const kmFromTown = await townDistance(ctx, tenant);
    const docs = await Promise.all(resortIds.map((id) => ctx.db.get("resorts", id)));
    return await Promise.all(docs.filter((resort): resort is Doc<"resorts"> => resort?.tenantId === tenant._id).map(async (resort) => ({
      ...await presentResort(ctx, resort, onDate), kmFromTown: kmFromTown(resort.location), bookingsOpen,
    })));
  },
});

async function resortOwnerCanBook(ctx: QueryCtx, resort: Doc<"resorts">) {
  const owner = resort.ownerId ? await ctx.db.get("profiles", resort.ownerId) : null;
  return owner !== null && owner.tenantId === resort.tenantId && !owner.suspended && owner.roles.includes("resort");
}

async function presentResort(ctx: QueryCtx, resort: Doc<"resorts">, onDate: string) {
  const tier = verificationTier(resort.permit, onDate);
  return {
    _id: resort._id, name: resort.name, description: resort.description, rating: resort.rating, tier,
    // The badge is about today, whatever dates the tourist is browsing (the same as on the resort's own page).
    trusted: verificationTier(resort.permit, localDate(Date.now())) === "verified" && isTrusted(true, resort.trustedUntil, localDate(Date.now())),
    canBookOnline: await resortOwnerCanBook(ctx, resort),
    location: resort.location ?? null,
    stayType: resort.stayType ?? "resort", demoMedia: resort.demoMedia ?? null,
    cover: resort.gallery?.[0] ? await ctx.storage.getUrl(resort.gallery[0]) : null,
  };
}

export const resorts = query({
  args: tenantArgs,
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "stays"))) return [];
    const docs = await ctx.db
      .query("resorts")
      .withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id))
      .take(30);
    const kmFromTown = await townDistance(ctx, tenant);
    return rankResorts(await Promise.all(docs.map(async (resort) => ({ ...await presentResort(ctx, resort, args.onDate), kmFromTown: kmFromTown(resort.location) }))));
  },
});

const defaultBolinaoStays = [
  ["casa carolina", /\bcasa carolina\b/],
  ["golden sands", /\bgolden sands\b/],
  ["of bolinao", /\btreasure[sd]? of bolinao\b/],
  ["g resort", /\bg (?:beach )?resort\b/],
] as const;

export async function pinnedStays(ctx: QueryCtx, tenant: Doc<"tenants">) {
  if (tenant.featuredStayIds !== undefined) {
    const stays = await Promise.all(tenant.featuredStayIds.map((id) => ctx.db.get("resorts", id)));
    return stays.filter((stay): stay is Doc<"resorts"> => stay?.tenantId === tenant._id);
  }
  if (tenant.slug !== "bolinao") return [];
  const matches = await Promise.all(defaultBolinaoStays.map(async ([search, pattern]) => {
    const candidates = await ctx.db.query("resorts").withSearchIndex("search_name", (q) =>
      q.search("name", search).eq("tenantId", tenant._id)).take(30);
    return candidates.find((stay) => pattern.test(stay.name.toLowerCase().replace(/[^a-z0-9]+/g, " ")));
  }));
  return matches.filter((stay): stay is Doc<"resorts"> => stay !== undefined);
}

export const featuredStays = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "stays"))) return [];
    const stays = await pinnedStays(ctx, tenant);
    return await Promise.all(stays.map(async (stay) => ({
      _id: stay._id,
      name: stay.name,
      stayType: stay.stayType ?? "resort",
      demoMedia: stay.demoMedia ?? null,
      cover: stay.gallery?.[0] ? await ctx.storage.getUrl(stay.gallery[0]) : null,
    })));
  },
});

async function spotPhotoAccess(ctx: QueryCtx, bookingId: Id<"bookings">) {
  const me = await requirePermission(ctx, "booking:review");
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking || booking.touristId !== me._id || booking.tenantId !== me.tenantId) {
    throw new ConvexError({ code: "spot_photo_unavailable" });
  }
  const spot = await spotForCompletedRide(ctx, booking);
  if (!spot) throw new ConvexError({ code: "spot_photo_unavailable" });
  const existing = await ctx.db.query("spotPhotos").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).unique();
  if (existing) throw new ConvexError({ code: "spot_photo_already_submitted" });
  return { me, spot };
}

export const checkSpotPhotoAccess = internalQuery({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    await spotPhotoAccess(ctx, bookingId);
    return null;
  },
});

export const saveSpotPhoto = internalMutation({
  args: { bookingId: v.id("bookings"), photoId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { bookingId, photoId }) => {
    const { me, spot } = await spotPhotoAccess(ctx, bookingId);
    await ctx.db.insert("spotPhotos", {
      tenantId: me.tenantId, destinationId: spot._id, bookingId, authorId: me._id, photoId, sanitized: true, status: "pending",
    });
    return null;
  },
});

export const submitSpotPhoto = action({
  args: { bookingId: v.id("bookings"), bytes: v.bytes(), mime: v.string() },
  returns: v.null(),
  handler: async (ctx, { bookingId, bytes, mime }): Promise<null> => {
    return ctx.runAction(internal.spotPhotoImages.store, { bookingId, bytes, mime });
  },
});

export const removeSpotPhoto = mutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const me = await requirePermission(ctx, "booking:review");
    const photo = await ctx.db.query("spotPhotos").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).unique();
    if (!photo || photo.authorId !== me._id || photo.tenantId !== me.tenantId) throw new ConvexError({ code: "spot_photo_unavailable" });
    if (photo.photoId) await ctx.storage.delete(photo.photoId);
    await ctx.db.delete("spotPhotos", photo._id);
    return null;
  },
});

export const spotPhotoQueue = query({
  args: { status: v.union(v.literal("pending"), v.literal("approved")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const { tenantId } = await requirePermission(ctx, "verification:manage");
    const rows = await ctx.db.query("spotPhotos").withIndex("by_tenantId_and_status", (q) =>
      q.eq("tenantId", tenantId).eq("status", status)).order(status === "pending" ? "asc" : "desc").paginate(paginationOpts);
    const page = await Promise.all(rows.page.map(async (row) => ({
      id: row._id,
      spot: (await ctx.db.get("destinations", row.destinationId))?.name ?? "Place removed",
      url: row.photoId && row.sanitized ? await privateMediaUrl(ctx, row.photoId, { requireSignature: true }) : null,
    })));
    return { ...rows, page };
  },
});

export const moderateSpotPhoto = mutation({
  args: { id: v.id("spotPhotos"), approve: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { id, approve }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const row = await ctx.db.get("spotPhotos", id);
    if (!row || row.tenantId !== me.tenantId || row.status === "rejected" || !row.photoId || (approve && (row.status !== "pending" || !row.sanitized))) {
      throw new ConvexError({ code: "spot_photo_unavailable" });
    }
    if (approve) {
      const spot = await ctx.db.get("destinations", row.destinationId);
      if (!spot || spot.tenantId !== me.tenantId) throw new ConvexError({ code: "spot_not_found" });
      await ctx.db.patch("spotPhotos", id, { status: "approved" });
    } else {
      await ctx.storage.delete(row.photoId);
      await ctx.db.patch("spotPhotos", id, { status: "rejected", photoId: undefined });
    }
    await audit(ctx, {
      tenantId: me.tenantId, actorId: me._id, action: approve ? "spot_photo.approved" : row.status === "approved" ? "spot_photo.unpublished" : "spot_photo.rejected",
      entity: "spotPhotos", entityId: id,
    });
    return null;
  },
});
