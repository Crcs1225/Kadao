import { answerBy, mayFinishWithoutScan, needsCheckInScan, certificateValid, clockLabel, customerMayCancel, dayText, formatPesoExact, guideCertified, guideListable, GuideOptionUnavailableError, isTrusted, manilaInstant, partnerMayCancel, quoteGuide, serviceFee, validRates } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { canBrowseService, configToday, operationsVersionInForce, settingsInForce, tenantBySlug, requireOpenService } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";
import { notifyActiveRoles } from "./lib/notify";
import { audit } from "./lib/audit";
import { addNotification, notifyBooking } from "./lib/notifications";
import { requireInTown, requireNotMyListing } from "./lib/town";
import { feeDue, feeView, settleOnCancel } from "./guideFees";
import { releaseToBusiness } from "./lib/gateway";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { partnerLetDown } from "./lib/reliability";

/**
 * P2-01 / P2-02: local tour guides. A guide is listed when the admin approved them and they are visible;
 * a valid LGU certificate is optional and shows as a badge (decided 2026-12-17). Tourists request a day the guide marked available;
 * the guide accepts (with an itinerary) or declines. The guide is paid in cash at the tour.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** How far ahead tourists can request a guide, and guides can open days. */
/** Unanswered requests one tourist may have open with one guide (inbox flood). */
const MAX_OPEN_PER_GUIDE = 3;
const GUIDE_BATCH_SIZE = 50;

function isCalendarDate(d: string) {
  if (!DATE.test(d)) return false;
  const t = Date.parse(`${d}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const startInstant = manilaInstant;

/** A date guides and tourists may plan for: from today to `guides.bookAheadDays` ahead (tenant setting). */
async function assertPlanningDate(ctx: QueryCtx, tenantId: Id<"tenants">, date: string) {
  const today = localDate(Date.now());
  const { guides } = await configToday(ctx, tenantId);
  if (!isCalendarDate(date) || date < today || date > addDays(today, guides.bookAheadDays)) throw new ConvexError({ code: "invalid_date" });
}

const firstName = (p: Doc<"profiles"> | null) => p?.name.split(" ")[0] ?? "Tourist";

export async function ownGuide(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "guide:manage_availability");
  const guide = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
  if (!guide) throw new ConvexError({ code: "not_a_guide" });
  return { me, guide };
}

async function dayIsBooked(ctx: QueryCtx, guideId: Id<"guides">, date: string) {
  const bookings = await Promise.all((["accepted", "completed"] as const).map((status) =>
    ctx.db.query("guideBookings").withIndex("by_guideId_and_status_and_date", (q) =>
      q.eq("guideId", guideId).eq("status", status).eq("date", date)).first(),
  ));
  return bookings.some(Boolean);
}

async function bookingDates(ctx: QueryCtx, guideId: Id<"guides">, dates: string[]) {
  const occupied = await Promise.all(dates.map((date) => dayIsBooked(ctx, guideId, date)));
  return new Set(dates.filter((_, i) => occupied[i]));
}

async function calendarDate(ctx: QueryCtx) {
  const clock = await ctx.db.query("guideCalendarClock").unique();
  // The persisted date wakes up subscriptions. Fresh queries remain accurate if the job is delayed.
  const today = localDate(Date.now());
  return clock && clock.date > today ? clock.date : today;
}

async function availableGuideProfile(ctx: QueryCtx, guide: Doc<"guides">) {
  const profile = await ctx.db.get("profiles", guide.profileId);
  return profile && profile.tenantId === guide.tenantId && !profile.suspended && profile.roles.includes("guide") ? profile : null;
}

async function card(ctx: QueryCtx, g: Doc<"guides">) {
  const p = await availableGuideProfile(ctx, g);
  if (!p) return null;
  const today = localDate(Date.now());
  const certified = guideCertified(g, today);
  return {
    _id: g._id,
    name: p?.name ?? "Guide",
    /** The guide's own profile photo (Explore, 2026-12-15); null shows their initials. */
    photoUrl: p.photoId ? await ctx.storage.getUrl(p.photoId) : null,
    bio: g.bio,
    specialties: g.specialties,
    rating: g.rating,
    ratingCount: g.ratingCount,
    toursServed: g.toursServed,
    rates: g.rates,
    // Only a certificate that is checked and current: app 1.3.0 still shows it as a badge.
    certificate: certified ? g.certificate : null,
    trusted: isTrusted(certified, g.trustedUntil, today),
  };
}

// ───────────────────────── public ─────────────────────────

/** Approved, visible guides (TC-P2-01-01). */
export const directory = query({
  args: { tenantSlug: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { tenantSlug, paginationOpts }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "guides"))) return { page: [], isDone: true, continueCursor: "" };
    // Visibility is checked while paginating, so a page is never cut short while more guides remain.
    const result = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) =>
      q.eq("tenantId", tenant._id).eq("status", "approved"))
      .filter((q) => q.eq(q.field("visible"), true))
      .paginate({ ...paginationOpts, numItems: Math.min(30, paginationOpts.numItems) });
    const cards = await Promise.all(result.page.map((guide) => card(ctx, guide)));
    // Kadao Trusted first on each page (G-08).
    return { ...result, page: cards.filter((guide) => guide !== null).sort((a, b) => Number(b.trusted) - Number(a.trusted)) };
  },
});

export const list = query({
  args: { tenantSlug: v.string(), onDate: v.string() },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "guides"))) return [];
    const approved = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(100);
    const shown = approved.filter((g) => g.visible);
    const cards = await Promise.all(shown.map((g) => card(ctx, g)));
    return cards.filter((guide) => guide !== null).sort((a, b) => Number(b.trusted) - Number(a.trusted) || b.rating - a.rating);
  },
});

/** One listed guide with the free days ahead (marked available and not booked). Null if not listed. */
export const get = query({
  args: { guideId: v.id("guides"), onDate: v.string() },
  handler: async (ctx, args) => {
    const g = await ctx.db.get("guides", args.guideId);
    if (!g) return null;
    const tenant = await ctx.db.get("tenants", g.tenantId);
    if (!tenant || !(await canBrowseService(ctx, tenant, "guides"))) return null;
    const today = await calendarDate(ctx);
    if (!g.visible || !guideListable(g) || !isCalendarDate(args.onDate)) return null;
    const guide = await card(ctx, g);
    if (!guide) return null;
    const settingsDate = localDate(Date.now());
    const version = await operationsVersionInForce(ctx, g.tenantId, settingsDate);
    const rules = version ? (await settingsInForce(ctx, tenant, settingsDate, version)).config.guides : null;
    const days = rules
      ? await ctx.db.query("guideDays").withIndex("by_guideId_and_date", (q) =>
        q.eq("guideId", g._id).gte("date", today).lte("date", addDays(today, rules.bookAheadDays))).take(rules.bookAheadDays + 1)
      : [];
    const bookedDates = await bookingDates(ctx, g._id, days.map((d) => d.date));
    const reviews = await ctx.db.query("guideReviews").withIndex("by_guideId", (q) => q.eq("guideId", g._id)).order("desc").take(5);
    return {
      ...guide,
      bookingOpen: rules !== null,
      freeDates: days.map((d) => d.date).filter((d) => !bookedDates.has(d)),
      reviews: reviews.map((r) => ({ _id: r._id, at: r._creationTime, rating: r.rating, comment: r.comment, reply: r.reply ?? null })),
    };
  },
});

// ───────────────────────── tourist ─────────────────────────

const requestArg = v.union(v.object({ kind: v.literal("hourly"), hours: v.number(), photoAddOn: v.boolean() }), v.object({ kind: v.literal("fullDay") }));

/** P2-02: request a guide for one day. Refused on a day the guide is not available (TC-P2-02-01). */
export const request = mutation({
  args: { guideId: v.id("guides"), date: v.string(), startTime: v.string(), groupSize: v.number(), request: requestArg, note: v.string() },
  returns: v.id("guideBookings"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "guides");
    const g = await ctx.db.get("guides", args.guideId);
    requireInTown(g, me, "guide_not_found");
    requireNotMyListing(me, g.profileId);
    if (!(await availableGuideProfile(ctx, g))) throw new ConvexError({ code: "guide_not_available" });
    await assertPlanningDate(ctx, g.tenantId, args.date);
    const today = localDate(Date.now());
    if (!g.visible || !guideListable(g)) throw new ConvexError({ code: "guide_not_available" });
    if (!TIME.test(args.startTime)) throw new ConvexError({ code: "invalid_time" });
    if (startInstant(args.date, args.startTime) <= Date.now()) throw new ConvexError({ code: "request_expired" });
    const { guides: rules } = await configToday(ctx, g.tenantId);
    if (!Number.isInteger(args.groupSize) || args.groupSize < 1 || args.groupSize > rules.maxGroup) throw new ConvexError({ code: "invalid_group_size", max: rules.maxGroup });
    const note = args.note.trim();
    if (note.length > 300) throw new ConvexError({ code: "invalid_message" });

    const open = await ctx.db.query("guideDays").withIndex("by_guideId_and_date", (q) => q.eq("guideId", g._id).eq("date", args.date)).first();
    if (!open || (await dayIsBooked(ctx, g._id, args.date))) throw new ConvexError({ code: "guide_unavailable_on_date" });

    const mine = await ctx.db.query("guideBookings").withIndex("by_touristId_and_guideId_and_status_and_date", (q) =>
      q.eq("touristId", me._id).eq("guideId", g._id).eq("status", "requested").gte("date", today)).take(MAX_OPEN_PER_GUIDE);
    if (mine.length >= MAX_OPEN_PER_GUIDE) throw new ConvexError({ code: "too_many_open_requests" });

    let quote;
    try {
      quote = quoteGuide(g.rates, args.request);
    } catch (e) {
      if (e instanceof GuideOptionUnavailableError) throw new ConvexError({ code: "guide_option_unavailable", option: e.option });
      throw new ConvexError({ code: "invalid_hours" });
    }

    const id = await ctx.db.insert("guideBookings", {
      tenantId: g.tenantId, guideId: g._id, touristId: me._id, date: args.date, startTime: args.startTime, groupSize: args.groupSize,
      request: args.request, quote, note, status: "requested",
    });
    await ctx.scheduler.runAt(answerBy(Date.now(), startInstant(args.date, args.startTime)), internal.guides.closeUnanswered, { guideBookingId: id });
    await notifyBooking(ctx, g.tenantId, g.profileId, "New tour request", `${firstName(me)} · ${dayText(args.date)} ${clockLabel(args.startTime)} · ${args.groupSize} pax. Accept or decline in your guide dashboard.`);
    return id;
  },
});

/** The tourist's guide bookings, newest first. */
export const myBookings = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("guideBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(50);
    return await Promise.all(rows.map((booking) => presentTouristBooking(ctx, booking)));
  },
});

const requestDeadline = (b: Doc<"guideBookings">) => b.status === "requested" ? answerBy(b._creationTime, startInstant(b.date, b.startTime)) : null;

async function presentTouristBooking(ctx: QueryCtx, booking: Doc<"guideBookings">) {
  const guide = await ctx.db.get("guides", booking.guideId);
  const profile = guide ? await ctx.db.get("profiles", guide.profileId) : null;
  const review = await ctx.db.query("guideReviews").withIndex("by_guideBookingId", (q) => q.eq("guideBookingId", booking._id)).first();
  return {
    _id: booking._id, guideId: booking.guideId, guideName: profile?.name ?? "Guide",
    date: booking.date, startTime: booking.startTime, groupSize: booking.groupSize,
    request: booking.request, quote: booking.quote, note: booking.note, status: booking.status,
    itinerary: booking.itinerary ?? null, closed: booking.closed ?? null, answerBy: requestDeadline(booking), ...feeView(booking, Date.now()),
    checkedInAt: booking.checkedInAt ?? null,
    canCancel: booking.checkedInAt === undefined && customerMayCancel.guide({ status: booking.status, date: booking.date, startsAt: startInstant(booking.date, booking.startTime) }, Date.now(), localDate(Date.now())), myRating: review?.rating ?? null,
  };
}

export const touristHistory = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.union(v.literal("all"), v.literal("requested"), v.literal("accepted"), v.literal("declined"), v.literal("cancelled"), v.literal("completed")),
  },
  handler: async (ctx, { paginationOpts, status }) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = status === "all"
      ? ctx.db.query("guideBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id))
      : ctx.db.query("guideBookings").withIndex("by_touristId_and_status", (q) => q.eq("touristId", me._id).eq("status", status));
    const result = await rows.order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 24) });
    return { ...result, page: await Promise.all(result.page.map((booking) => presentTouristBooking(ctx, booking))) };
  },
});

export const receipt = query({
  args: { guideBookingId: v.id("guideBookings") },
  handler: async (ctx, { guideBookingId }) => {
    const me = await requirePermission(ctx, "booking:create");
    const booking = await ctx.db.get("guideBookings", guideBookingId);
    if (!booking || booking.touristId !== me._id || booking.tenantId !== me.tenantId || booking.status !== "completed") return null;
    const guide = await ctx.db.get("guides", booking.guideId);
    const profile = guide ? await ctx.db.get("profiles", guide.profileId) : null;
    return {
      guest: me.name,
      guide: profile?.name ?? "Local guide",
      date: booking.date,
      startTime: booking.startTime,
      groupSize: booking.groupSize,
      quote: booking.quote,
      itinerary: booking.itinerary ?? null,
    };
  },
});

/** The tourist cancels a request or an accepted tour before its day. */
export const cancel = mutation({
  args: { guideBookingId: v.id("guideBookings") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const b = await ctx.db.get("guideBookings", args.guideBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    // Once the tour has started, the guide closes it (and is paid). The rules are in core cancellation.ts.
    if (!customerMayCancel.guide({ status: b.status, date: b.date, startsAt: startInstant(b.date, b.startTime) }, Date.now(), localDate(Date.now()))) throw new ConvexError({ code: "cannot_cancel", status: b.status });
    // The guide scanned the start: the tour is under way, even before its booked start time.
    if (b.checkedInAt !== undefined) throw new ConvexError({ code: "cannot_cancel", status: "started" });
    if (await manualPaymentWaiting(ctx, b._id)) throw new ConvexError({ code: "manual_payment_pending" });
    const money = await settleOnCancel(ctx, b, "tourist");
    await ctx.db.patch("guideBookings", b._id, { status: "cancelled" });
    const g = await ctx.db.get("guides", b.guideId);
    if (g) await notifyBooking(ctx, g.tenantId, g.profileId, "Tour cancelled", `${firstName(me)} cancelled the tour on ${dayText(b.date)}. The day is free again.`);
    if (money) await notifyBooking(ctx, b.tenantId, b.touristId, "Tour cancelled", money.trim());
    return null;
  },
});

/** Rate a completed guided tour, once. The guide's average moves like a driver's (stored unrounded). */
export const review = mutation({
  args: { guideBookingId: v.id("guideBookings"), rating: v.number(), comment: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:review");
    const b = await ctx.db.get("guideBookings", args.guideBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    if (b.status !== "completed") throw new ConvexError({ code: "cannot_rate", status: b.status });
    if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) throw new ConvexError({ code: "invalid_rating" });
    const comment = args.comment.trim();
    if (comment.length > 500) throw new ConvexError({ code: "comment_too_long" });
    if (await ctx.db.query("guideReviews").withIndex("by_guideBookingId", (q) => q.eq("guideBookingId", b._id)).first()) throw new ConvexError({ code: "already_rated" });
    await ctx.db.insert("guideReviews", { tenantId: b.tenantId, guideId: b.guideId, guideBookingId: b._id, touristId: me._id, rating: args.rating, comment });
    const g = await ctx.db.get("guides", b.guideId);
    if (g) await ctx.db.patch("guides", g._id, { rating: (g.rating * g.ratingCount + args.rating) / (g.ratingCount + 1), ratingCount: g.ratingCount + 1 });
    return null;
  },
});

// ───────────────────────── guide ─────────────────────────

/** Everything the guide dashboard needs, live. `onDate` = tenant-local today (queries cannot read the clock). */
export const dashboard = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "guide:manage_availability");
    const guide = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    if (!guide) return null;
    if (!isCalendarDate(args.onDate)) throw new ConvexError({ code: "invalid_date" });
    const horizon = addDays(args.onDate, 34);
    const days = await ctx.db.query("guideDays").withIndex("by_guideId_and_date", (q) => q.eq("guideId", guide._id).gte("date", args.onDate).lte("date", horizon)).take(40);
    const open = new Set(days.map((d) => d.date));

    const withTourist = async (b: Doc<"guideBookings">) => ({
      _id: b._id, date: b.date, startTime: b.startTime, groupSize: b.groupSize, request: b.request, quote: b.quote, note: b.note,
      status: b.status, itinerary: b.itinerary ?? null, answerBy: requestDeadline(b), feeWaiting: feeDue(b, Date.now()), checkedInAt: b.checkedInAt ?? null,
      canCancel: partnerMayCancel.guide({ status: b.status, checkedInAt: b.checkedInAt, startsAt: startInstant(b.date, b.startTime) }, Date.now()), touristFirstName: firstName(await ctx.db.get("profiles", b.touristId)),
    });
    const requests = await ctx.db.query("guideBookings").withIndex("by_guideId_and_status_and_date", (q) =>
      q.eq("guideId", guide._id).eq("status", "requested").gte("date", args.onDate)).take(50);
    const upcoming = await ctx.db.query("guideBookings").withIndex("by_guideId_and_status_and_date", (q) =>
      q.eq("guideId", guide._id).eq("status", "accepted").gte("date", args.onDate)).take(100);
    // Reserve space for upcoming tours even if past tours still need to be marked complete.
    const overdue = await ctx.db.query("guideBookings").withIndex("by_guideId_and_status_and_date", (q) =>
      q.eq("guideId", guide._id).eq("status", "accepted").lt("date", args.onDate)).order("desc").take(50);
    const completed = await ctx.db.query("guideBookings").withIndex("by_guideId_and_status", (q) => q.eq("guideId", guide._id).eq("status", "completed")).order("desc").take(200);
    const calendarDates = Array.from({ length: 35 }, (_, i) => addDays(args.onDate, i));
    const bookedDates = await bookingDates(ctx, guide._id, calendarDates);
    const month = args.onDate.slice(0, 7);
    const reviews = await ctx.db.query("guideReviews").withIndex("by_guideId", (q) => q.eq("guideId", guide._id)).order("desc").take(5);

    return {
      guideId: guide._id,
      name: me.name,
      status: guide.status,
      certificate: guide.certificate,
      certificateValid: certificateValid(guide.certificate, args.onDate),
      certificateUnchecked: guide.certificateUnchecked ?? false,
      listed: guide.visible && guideListable(guide),
      bio: guide.bio,
      specialties: guide.specialties,
      rates: guide.rates,
      visible: guide.visible,
      rating: guide.rating,
      ratingCount: guide.ratingCount,
      toursServed: guide.toursServed,
      monthEarnings: completed.filter((b) => b.date.startsWith(month)).reduce((s, b) => s + b.quote.total, 0),
      calendar: calendarDates.map((date) => ({ date, state: bookedDates.has(date) ? ("booked" as const) : open.has(date) ? ("available" as const) : ("off" as const) })),
      requests: await Promise.all(requests.map(withTourist)),
      upcoming: await Promise.all([...overdue, ...upcoming].map(withTourist)),
      reviews: await Promise.all(
        reviews.map(async (r) => ({ _id: r._id, at: r._creationTime, rating: r.rating, comment: r.comment, reply: r.reply ?? null, touristFirstName: firstName(await ctx.db.get("profiles", r.touristId)) })),
      ),
    };
  },
});

/** Bio, specialties and prices. `visible` is optional: omit it so a save never undoes the switch below. */
export const updateProfile = mutation({
  args: {
    bio: v.string(),
    specialties: v.array(v.string()),
    rates: v.object({ hourly: v.number(), photoAddOn: v.union(v.number(), v.null()), fullDayPackage: v.union(v.number(), v.null()) }),
    visible: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { guide } = await ownGuide(ctx);
    const bio = args.bio.trim();
    const specialties = args.specialties.map((s) => s.trim()).filter(Boolean);
    if (bio.length > 500 || specialties.length > 5 || specialties.some((s) => s.length > 40)) throw new ConvexError({ code: "invalid_profile" });
    if (!validRates(args.rates)) throw new ConvexError({ code: "invalid_rates" });
    await ctx.db.patch("guides", guide._id, { bio, specialties, rates: args.rates, ...(args.visible === undefined ? {} : { visible: args.visible }) });
    return null;
  },
});

/** The "shown to tourists" switch alone, so it never overwrites a fresher profile edit. */
export const setVisible = mutation({
  args: { visible: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { visible }) => {
    const { guide } = await ownGuide(ctx);
    await ctx.db.patch("guides", guide._id, { visible });
    return null;
  },
});

/** Submit or renew the LGU certificate. An approved guide stays listed; the certificate counts after the admin's check. */
export const submitCertificate = mutation({
  args: { number: v.string(), expiresOn: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, guide } = await ownGuide(ctx);
    const number = args.number.trim();
    if (number.length < 3 || number.length > 40) throw new ConvexError({ code: "invalid_certificate" });
    if (!isCalendarDate(args.expiresOn) || args.expiresOn < localDate(Date.now())) throw new ConvexError({ code: "invalid_certificate" });
    if (guide.status === "rejected") throw new ConvexError({ code: "guide_rejected" });
    await ctx.db.patch("guides", guide._id, { certificate: { number, expiresOn: args.expiresOn }, certificateUnchecked: true, expiryNotifiedOn: undefined });
    await notifyActiveRoles(ctx, guide.tenantId, ["admin", "super_admin"], "Guide certificate to verify", `${me.name} sent certificate ${number}, valid until ${dayText(args.expiresOn, true)}. Check it with the LGU and approve it in Guides.`);
    return null;
  },
});

/** Mark a day available or not. A booked day cannot be closed; cancel with the tourist first. */
export const setDay = mutation({
  args: { date: v.string(), available: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { guide } = await ownGuide(ctx);
    await assertPlanningDate(ctx, guide.tenantId, args.date);
    const row = await ctx.db.query("guideDays").withIndex("by_guideId_and_date", (q) => q.eq("guideId", guide._id).eq("date", args.date)).first();
    if (args.available && !row) await ctx.db.insert("guideDays", { tenantId: guide.tenantId, guideId: guide._id, date: args.date });
    if (!args.available && row) {
      if (await dayIsBooked(ctx, guide._id, args.date)) throw new ConvexError({ code: "day_booked" });
      await ctx.db.delete(row._id);
    }
    return null;
  },
});

/** Accept (with an itinerary) or decline a request. Accepting books the day and declines other requests for it. */
export const respond = mutation({
  args: { guideBookingId: v.id("guideBookings"), accept: v.boolean(), itinerary: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, guide } = await ownGuide(ctx);
    const b = await ctx.db.get("guideBookings", args.guideBookingId);
    if (!b || b.guideId !== guide._id) throw new ConvexError({ code: "request_not_found" });
    if (b.status !== "requested") throw new ConvexError({ code: "already_answered" });
    if (!args.accept) {
      await ctx.db.patch("guideBookings", b._id, { status: "declined" });
      await notifyBooking(ctx, b.tenantId, b.touristId, `${me.name} cannot guide you`, `Your request for ${dayText(b.date)} was declined. Try another day or guide.`);
      return null;
    }
    const itinerary = (args.itinerary ?? "").trim();
    if (itinerary.length > 500) throw new ConvexError({ code: "invalid_message" });
    if (startInstant(b.date, b.startTime) <= Date.now()) throw new ConvexError({ code: "request_expired" });
    if (!guideListable(guide)) throw new ConvexError({ code: "guide_not_available" });
    const open = await ctx.db.query("guideDays").withIndex("by_guideId_and_date", (q) =>
      q.eq("guideId", guide._id).eq("date", b.date)).first();
    if (!open) throw new ConvexError({ code: "guide_unavailable_on_date" });
    if (await dayIsBooked(ctx, guide._id, b.date)) throw new ConvexError({ code: "day_booked" });
    // Kadao's fee (decided 2026-12-11): paid online within the town's time, never later than the tour's start.
    const { config } = await settingsInForce(ctx, (await ctx.db.get("tenants", b.tenantId))!, b.date);
    const fee = serviceFee("guide", config.fees, b.quote.total);
    const payBy = fee > 0 ? Math.min(Date.now() + config.guides.payWithinHours * 3_600_000, startInstant(b.date, b.startTime)) : undefined;
    await ctx.db.patch("guideBookings", b._id, { status: "accepted", itinerary, ...(fee > 0 ? { fee, payBy } : {}) });
    if (payBy !== undefined) await ctx.scheduler.runAt(payBy, internal.guideFees.expireUnpaid, { guideBookingId: b._id });
    await notifyBooking(ctx, b.tenantId, b.touristId, `${me.name} will guide you`, `${dayText(b.date)} at ${clockLabel(b.startTime)}.${itinerary ? ` Plan: ${itinerary.slice(0, 140)}` : ""}${fee > 0 ? ` Pay Kadao's ${formatPesoExact(fee)} booking fee in the app to confirm the tour.` : ""}`);
    await declineCompetingRequests(ctx, b, me.name);
    return null;
  },
});

async function declineCompetingRequests(ctx: MutationCtx, booking: Doc<"guideBookings">, guideName: string) {
  const rows = await ctx.db.query("guideBookings").withIndex("by_guideId_and_status_and_date", (q) =>
    q.eq("guideId", booking.guideId).eq("status", "requested").eq("date", booking.date)).take(GUIDE_BATCH_SIZE + 1);
  for (const other of rows.slice(0, GUIDE_BATCH_SIZE)) {
    await ctx.db.patch("guideBookings", other._id, { status: "declined" });
    await notifyBooking(ctx, other.tenantId, other.touristId, `${guideName} is booked on ${dayText(booking.date)}`, "Your request was declined because the day is now booked. Try another day or guide.");
  }
  if (rows.length > GUIDE_BATCH_SIZE) {
    await ctx.scheduler.runAfter(0, internal.guides.declineCompetingBatch, { bookingId: booking._id, guideName });
  }
}

export const declineCompetingBatch = internalMutation({
  args: { bookingId: v.id("guideBookings"), guideName: v.string() },
  returns: v.null(),
  handler: async (ctx, { bookingId, guideName }) => {
    const booking = await ctx.db.get("guideBookings", bookingId);
    // A cancellation can reopen the day between batches. Keep requests eligible if that happens.
    if (booking?.status === "accepted" || booking?.status === "completed") {
      await declineCompetingRequests(ctx, booking, guideName);
    }
    return null;
  },
});

/** The guide cannot make an accepted tour (sick, bad weather). Nothing was paid online; the day closes so nobody books it. */
export const cancelByGuide = mutation({
  args: { guideBookingId: v.id("guideBookings"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, guide } = await ownGuide(ctx);
    const b = await ctx.db.get("guideBookings", args.guideBookingId);
    if (!b || b.guideId !== guide._id) throw new ConvexError({ code: "request_not_found" });
    if (!partnerMayCancel.guide({ status: b.status, checkedInAt: b.checkedInAt, startsAt: startInstant(b.date, b.startTime) }, Date.now())) throw new ConvexError({ code: "cannot_cancel", status: b.status });
    const reason = args.reason.trim();
    if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
    const money = await settleOnCancel(ctx, b, "guide");
    await ctx.db.patch("guideBookings", b._id, { status: "cancelled", closed: { by: "partner", reason } });
    const day = await ctx.db.query("guideDays").withIndex("by_guideId_and_date", (q) => q.eq("guideId", guide._id).eq("date", b.date)).first();
    if (day) await ctx.db.delete("guideDays", day._id);
    await partnerLetDown(ctx, { tenantId: b.tenantId, partner: { kind: "guide", id: guide._id }, name: me.name, type: "cancelled", booking: `guideBookings:${b._id}`, notices: [
      { to: b.touristId, title: "Your guide cancelled", body: `${me.name} cannot guide you on ${dayText(b.date)}: ${reason} You can ask another guide.${money}` },
    ] });
    await audit(ctx, { tenantId: b.tenantId, actorId: me._id, action: "guide_booking.cancelled_by_guide", entity: "guideBookings", entityId: b._id, detail: reason });
    return null;
  },
});

/** Nobody answered by the deadline (core answerBy): the tourist is told, so they can ask someone else in time. */
export const closeUnanswered = internalMutation({
  args: { guideBookingId: v.id("guideBookings") },
  returns: v.null(),
  handler: async (ctx, { guideBookingId }) => {
    const b = await ctx.db.get("guideBookings", guideBookingId);
    if (b?.status !== "requested") return null;
    await ctx.db.patch("guideBookings", b._id, { status: "declined", closed: { by: "no_answer" } });
    const g = await ctx.db.get("guides", b.guideId);
    const name = (g && (await ctx.db.get("profiles", g.profileId))?.name) ?? "The guide";
    const tourist = { to: b.touristId, title: "Your guide did not answer", body: `${name} did not answer your request for ${dayText(b.date)}, so it was closed. Try another guide.` };
    if (!g) await notifyBooking(ctx, b.tenantId, tourist.to, tourist.title, tourist.body);
    else await partnerLetDown(ctx, { tenantId: b.tenantId, partner: { kind: "guide", id: g._id }, name, type: "no_answer", booking: `guideBookings:${b._id}`, notices: [
      tourist, { to: g.profileId, title: "Tour request closed", body: `You did not answer the request for ${dayText(b.date)} in time.` },
    ] });
    return null;
  },
});

/** After the tour: mark it done (cash received). The tourist can then rate it. */
export const complete = mutation({
  args: { guideBookingId: v.id("guideBookings") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { guide } = await ownGuide(ctx);
    const b = await ctx.db.get("guideBookings", args.guideBookingId);
    if (!b || b.guideId !== guide._id) throw new ConvexError({ code: "request_not_found" });
    await finishTour(ctx, guide, b, { byScan: false });
    return null;
  },
});

/** Whether the tour's time is over (full-day bookings have no configured duration; they end with the day). */
export function tourEnded(b: Doc<"guideBookings">, now = Date.now()) {
  return b.request.kind === "hourly"
    ? startInstant(b.date, b.startTime) + b.request.hours * 3_600_000 <= now
    : b.date < localDate(now);
}

/**
 * Completes a tour once its time is over (cash received). Tours from the check-in QR's start (checkIns.ts) are
 * completed only by the guide scanning the tourist's QR again at the end, after the scan that started them.
 */
export async function finishTour(ctx: MutationCtx, guide: Doc<"guides">, b: Doc<"guideBookings">, { byScan, byAdmin = false }: { byScan: boolean; byAdmin?: boolean }) {
  if (b.status === "completed") return;
  if (b.status !== "accepted" || !tourEnded(b)) throw new ConvexError({ code: "cannot_complete", status: b.status });
  // An admin closes a tour the guide forgot to scan, after asking both (checkIns.closeUnscannedTour).
  if (needsCheckInScan(b.date) && !byAdmin) {
    if (b.checkedInAt === undefined) throw new ConvexError({ code: "check_in_scan_required" });
    // A missed end scan must not lock the guide's pay: from the day after the tour, the start scan is proof enough.
    if (!byScan && !mayFinishWithoutScan(localDate(Date.now()), b.date)) throw new ConvexError({ code: "complete_by_scan" });
  }
  await ctx.db.patch("guideBookings", b._id, { status: "completed" });
  if (b.chargeId) await releaseToBusiness(ctx, b.chargeId);
  await ctx.db.patch("guides", guide._id, { toursServed: guide.toursServed + 1 });
  await notifyBooking(ctx, b.tenantId, b.touristId, "Tour completed", "Thanks for touring Bolinao! You can now rate your guide.");
}

/** The guide answers a review once (shown under it on the public profile). */
export const replyReview = mutation({
  args: { reviewId: v.id("guideReviews"), reply: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { guide } = await ownGuide(ctx);
    const r = await ctx.db.get("guideReviews", args.reviewId);
    if (!r || r.guideId !== guide._id) throw new ConvexError({ code: "review_not_found" });
    if (r.reply) throw new ConvexError({ code: "already_answered" });
    const reply = args.reply.trim();
    if (reply.length === 0 || reply.length > 500) throw new ConvexError({ code: "invalid_message" });
    await ctx.db.patch("guideReviews", r._id, { reply });
    return null;
  },
});

// ───────────────────────── certificate expiry (TC-P2-01-02) ─────────────────────────

/** Daily job (crons.ts): tell each listed guide once when their certificate has expired. The badge is gone already; they stay listed. */
export const notifyExpiredCertificates = internalMutation({
  args: { cursor: v.optional(v.string()), date: v.optional(v.string()) },
  returns: v.number(),
  handler: async (ctx, { cursor, date }) => {
    const today = date ?? localDate(Date.now());
    if (cursor === undefined) {
      const clock = await ctx.db.query("guideCalendarClock").unique();
      if (!clock) await ctx.db.insert("guideCalendarClock", { date: today });
      else if (clock.date < today) await ctx.db.patch("guideCalendarClock", clock._id, { date: today });
    }
    const page = await ctx.db.query("guides").withIndex("by_status", (q) => q.eq("status", "approved"))
      .paginate({ cursor: cursor ?? null, numItems: GUIDE_BATCH_SIZE });
    let notified = 0;
    for (const g of page.page) {
      if (!g.certificate || certificateValid(g.certificate, today) || g.expiryNotifiedOn === g.certificate.expiresOn) continue;
      await notifyBooking(ctx, g.tenantId, g.profileId, "Your guide certificate expired", "Tourists can still book you. Add a renewed certificate in your guide dashboard.");
      await ctx.db.patch("guides", g._id, { expiryNotifiedOn: g.certificate.expiresOn });
      notified++;
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.guides.notifyExpiredCertificates, { cursor: page.continueCursor, date: today });
    return notified;
  },
});

// ───────────────────────── onboarding ─────────────────────────

/** The signed-in guide account's record status, or null when it has none yet (it registers first). */
export const myStatus = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "guide:manage_availability");
    const guide = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    return guide ? { status: guide.status } : null;
  },
});

/**
 * A guide account without a guide record (for example one that accepted a beta invitation) sets up
 * its profile here. It starts pending and hidden until the admin approves it in Guides. The LGU
 * certificate is optional.
 */
export const register = mutation({
  args: { bio: v.string(), specialties: v.array(v.string()), hourlyRate: v.number() },
  returns: v.id("guides"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "guide:manage_availability");
    if (me.activeRole !== "guide") throw new ConvexError({ code: "forbidden" });
    if (await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique()) throw new ConvexError({ code: "guide_already_registered" });
    const bio = args.bio.trim();
    const specialties = args.specialties.map((s) => s.trim()).filter(Boolean);
    if (bio.length < 10 || bio.length > 500 || specialties.length > 5 || specialties.some((s) => s.length > 40)) throw new ConvexError({ code: "invalid_profile" });
    const rates = { hourly: args.hourlyRate, photoAddOn: null, fullDayPackage: null };
    if (!validRates(rates)) throw new ConvexError({ code: "invalid_rates" });
    const guideId = await ctx.db.insert("guides", {
      tenantId: me.tenantId, profileId: me._id, bio, specialties, certificate: null, status: "pending", rates,
      visible: false, rating: 0, ratingCount: 0, toursServed: 0,
    });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "guide.registered", entity: "guides", entityId: guideId });
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "Guide to approve", `${me.name} set up a guide profile. Approve it in Guides.`);
    return guideId;
  },
});
