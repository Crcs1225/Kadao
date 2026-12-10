import { addDays, answerBy, canBookOnline, quoteStayTotal, verificationTier } from "@kadao/core";
import { paginationOptsValidator, type FilterBuilder, type NamedTableInfo } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { action, internalMutation, internalQuery, mutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { optionalProfile, requirePermission } from "./lib/auth";
import { chargeWithSplit, refundInFull, refundSentence, releaseToBusiness, type GatewayMethod, type ManualCharge } from "./lib/gateway";
import { startDispatch, dispatchAreaFor, uniqueTripCode } from "./lib/bookingRules";
import { canBrowseService, configToday, settingsInForce, requireOpenService } from "./lib/tenant";
import { assertRoomCommitments, isStayDate, MAX_ROOM_UNITS, MAX_STAY_NIGHTS, PUBLIC_INVENTORY_READ_LIMIT, stayAvailability, stayQuote } from "./lib/stayInventory";
import { DAY_MS, localDate } from "./lib/time";
import { idempotentMutation } from "./lib/idempotency";
import { latestStayRefund, openStayRefund } from "./stayRefunds";
import { changePayoutAccount } from "./lib/payoutAccount";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { charterBookingFields, firstBookableVehicle, priceCharter, rateCardFor } from "./rideRates";
import { terminalPlace } from "./lib/rideRoutes";
import { addNotification } from "./lib/notifications";

function nights(checkIn: string, checkOut: string) {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

const selectedPromotion = v.optional(v.union(v.string(), v.null()));

/** A request the place declined, or that was cancelled, does not use up a promotion. */
const wentAhead = (q: FilterBuilder<NamedTableInfo<DataModel, "resortBookings">>) =>
  q.and(q.neq(q.field("status"), "declined"), q.neq(q.field("status"), "cancelled"));

async function bookingPromotions(ctx: QueryCtx, resort: Doc<"resorts">, profile: Doc<"profiles"> | null) {
  const promos = (resort.promos ?? []).filter((promo) => promo.through >= localDate(Date.now()));
  const touristId = profile?.tenantId === resort.tenantId && profile.activeRole === "tourist" ? profile._id : undefined;
  return Promise.all(promos.map(async (promo) => {
    if (!touristId) return { ...promo, used: false };
    const prior = await ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_promoId",
      (q) => q.eq("touristId", touristId).eq("resortId", resort._id).eq("promoId", promo.id)).filter(wentAhead).first();
    // Older requests saved the promotion's name in the price snapshot.
    const legacy = prior ? null : await ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_promoName_and_promoId",
      (q) => q.eq("touristId", touristId).eq("resortId", resort._id).eq("stayPrice.promoName", promo.name).eq("promoId", undefined)).filter(wentAhead).first();
    return { ...promo, used: Boolean(prior || legacy) };
  }));
}

async function promotionQuote(ctx: QueryCtx, resort: Doc<"resorts">, room: Doc<"rooms">, profile: Doc<"profiles"> | null,
  { checkIn, checkOut, promoId }: { checkIn: string; checkOut: string; promoId?: string | null },
) {
  const base = stayQuote({ ...resort, promos: [] }, room, checkIn, checkOut);
  const promos = await bookingPromotions(ctx, resort, profile);
  const eligible = promos.flatMap((promo) => {
    if (promo.used) return [];
    const price = stayQuote({ ...resort, promos: [promo] }, room, checkIn, checkOut);
    return price.discount > 0 ? [{ id: promo.id, price }] : [];
  });
  const chosen = promoId === undefined
    ? eligible.reduce<(typeof eligible)[number] | undefined>((best, option) =>
      !best || option.price.discount > best.price.discount ||
      (option.price.discount === best.price.discount && option.id.localeCompare(best.id) < 0) ? option : best, undefined)
    : eligible.find((option) => option.id === promoId);
  return {
    price: chosen?.price ?? base, appliedPromoId: chosen?.id,
    eligiblePromoIds: eligible.map((option) => option.id),
    promotionUnavailable: typeof promoId === "string" && !chosen,
  };
}

/** Check-in from today (tenant-local), check-out after check-in, at most 30 nights. */
export function assertStay(checkIn: string, checkOut: string) {
  const today = localDate(Date.now());
  if (!isStayDate(checkIn) || !isStayDate(checkOut)) {
    throw new ConvexError({ code: "invalid_dates" });
  }
  const n = nights(checkIn, checkOut);
  if (checkIn < today || n < 1 || n > MAX_STAY_NIGHTS) throw new ConvexError({ code: "invalid_dates" });
}

// A deposit still held stays.settleDays after check-out (noon) is released to the place (tenant setting).

/** A tourist may have at most this many unanswered requests and inquiries open at one resort (owner inbox flood). */
const MAX_OPEN_PER_RESORT = 3;

async function assertFewOpenRequests(ctx: QueryCtx, touristId: Id<"profiles">, resortId: Id<"resorts">) {
  const [requests, inquiries] = await Promise.all([
    ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_status_and_checkIn",
      (q) => q.eq("touristId", touristId).eq("resortId", resortId).eq("status", "requested").gte("checkIn", localDate(Date.now()))).take(MAX_OPEN_PER_RESORT),
    ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_status_and_reply",
      (q) => q.eq("touristId", touristId).eq("resortId", resortId).eq("status", "inquiry").eq("reply", undefined)).take(MAX_OPEN_PER_RESORT),
  ]);
  if (requests.length + inquiries.length >= MAX_OPEN_PER_RESORT) throw new ConvexError({ code: "too_many_open_requests" });
}

async function notifyProfile(ctx: MutationCtx, profileId: Id<"profiles">, tenantId: Id<"tenants">, title: string, body: string) {
  await addNotification(ctx, { tenantId, profileId, type: "booking", title, body });
}

/** Public resort page: tier, rooms and whether it can be booked online. */
async function availableResortOwner(ctx: QueryCtx, resort: Doc<"resorts">) {
  const owner = resort.ownerId ? await ctx.db.get("profiles", resort.ownerId) : null;
  return owner && owner.tenantId === resort.tenantId && !owner.suspended && owner.roles.includes("resort") ? owner : null;
}

export const get = query({
  args: { resortId: v.string(), onDate: v.string() },
  handler: async (ctx, args) => {
    const resortId = ctx.db.normalizeId("resorts", args.resortId);
    if (!resortId) return null;
    const resort = await ctx.db.get("resorts", resortId);
    if (!resort) return null;
    if (!(await canBrowseService(ctx, await ctx.db.get("tenants", resort.tenantId), "stays"))) return null;
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const owner = await availableResortOwner(ctx, resort);
    const tier = verificationTier(resort.permit, localDate(Date.now()));
    return {
      _id: resort._id,
      name: resort.name,
      description: resort.description,
      stayType: resort.stayType ?? "resort",
      demoMedia: resort.demoMedia ?? null,
      profilePhoto: resort.profilePhotoId ? await ctx.storage.getUrl(resort.profilePhotoId) : null,
      photos: (await Promise.all((resort.gallery ?? []).slice(0, 20).map((id) => ctx.storage.getUrl(id)))).filter((url): url is string => url !== null),
      promos: await bookingPromotions(ctx, resort, await optionalProfile(ctx)),
      location: resort.location ?? null,
      rating: resort.rating,
      ratingCount: resort.ratingCount,
      tier,
      // Listings without an owner account on Kadao have nobody to confirm a request or read an inquiry.
      canBookOnline: canBookOnline(tier) && owner !== null,
      canInquire: owner !== null,
      rooms: await Promise.all(rooms.map(async (r) => ({ _id: r._id, name: r.name, nightlyRate: r.nightlyRate, capacity: r.capacity, units: r.units ?? 1, description: r.description ?? "", photos: (await Promise.all((r.photos ?? []).slice(0, 4).map((id) => ctx.storage.getUrl(id)))).filter((url): url is string => url !== null) }))),
    };
  },
});

function bookingContact(phoneInput?: string, facebookInput?: string) {
  const phone = phoneInput?.trim();
  const facebook = facebookInput?.trim();
  if (phone && (phone.length > 40 || !/^[+0-9() .-]+$/.test(phone))) throw new ConvexError({ code: "invalid_guest_contact" });
  if (facebook) {
    let url: URL;
    try { url = new URL(facebook); } catch { throw new ConvexError({ code: "invalid_guest_contact" }); }
    if (url.protocol !== "https:" || !["facebook.com", "www.facebook.com", "m.facebook.com", "fb.me", "m.me"].includes(url.hostname.toLowerCase()) || url.username || url.password || url.port || facebook.length > 500) throw new ConvexError({ code: "invalid_guest_contact" });
  }
  return { ...(phone ? { phone } : {}), ...(facebook ? { facebook } : {}) };
}

/** D-08: request a booking at a verified resort. The resort confirms or declines. */
export const request = idempotentMutation("resorts.request", {
  permission: "booking:create",
  args: { resortId: v.id("resorts"), roomId: v.id("rooms"), checkIn: v.string(), checkOut: v.string(), guests: v.optional(v.number()), expectedTotal: v.optional(v.number()), contactPhone: v.optional(v.string()), contactFacebook: v.optional(v.string()), promoId: selectedPromotion },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "stays");
    const resort = await ctx.db.get("resorts", args.resortId);
    const room = await ctx.db.get("rooms", args.roomId);
    if (!resort || resort.tenantId !== me.tenantId || !room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
    assertStay(args.checkIn, args.checkOut);
    if (!canBookOnline(verificationTier(resort.permit, args.checkOut))) throw new ConvexError({ code: "inquiry_only" });
    const owner = await availableResortOwner(ctx, resort);
    if (!owner) throw new ConvexError({ code: "resort_not_on_kadao" });
    const guests = args.guests ?? 1;
    if (!Number.isInteger(guests) || guests < 1 || guests > room.capacity) throw new ConvexError({ code: "stay_guest_capacity" });
    if ((await stayAvailability(ctx, room, args.checkIn, args.checkOut)).some((day) => day.available === 0)) {
      throw new ConvexError({ code: "stay_sold_out" });
    }
    const contact = bookingContact(args.contactPhone ?? me.phone ?? undefined, args.contactFacebook);
    const promotion = await promotionQuote(ctx, resort, room, me, args);
    if (promotion.promotionUnavailable) throw new ConvexError({ code: "stay_promotion_unavailable" });
    const stayPrice = promotion.price;
    if (args.expectedTotal !== undefined && args.expectedTotal !== stayPrice.total) throw new ConvexError({ code: "stay_price_changed" });
    await assertFewOpenRequests(ctx, me._id, resort._id);
    // P2-04: the deposit and Kadao's fee are fixed now, paid online once the resort confirms.
    const tenant = (await ctx.db.get("tenants", resort.tenantId))!;
    const { config } = await settingsInForce(ctx, tenant, args.checkIn);
    // The place sets its own deposit; Kadao only adds its flat booking fee.
    const deposit = quoteStayTotal({ stayTotal: stayPrice.total, nights: nights(args.checkIn, args.checkOut), depositPercent: resort.depositPercent ?? config.fees.depositPercent, bookingFee: config.fees.stayFee });
    const id = await ctx.db.insert("resortBookings", {
      tenantId: resort.tenantId, resortId: resort._id, roomId: room._id, touristId: me._id,
      checkIn: args.checkIn, checkOut: args.checkOut, guests, contact, stayPrice, promoId: promotion.appliedPromoId,
      status: "requested", pickupBookingId: null, stayQuote: deposit,
    });
    await ctx.scheduler.runAt(stayAnswerBy(Date.now(), args.checkIn), internal.resorts.closeUnanswered, { resortBookingId: id });
    await notifyProfile(ctx, owner._id, resort.tenantId, "New booking request", `${room.name}, ${args.checkIn} to ${args.checkOut}. Confirm or decline in the resort console.`);
    return id;
  },
});

/** A manual request recorded by the property owner. Confirmation reserves inventory. */
export const manualRequest = mutation({
  args: { roomId: v.id("rooms"), guestName: v.string(), phone: v.string(), facebook: v.optional(v.string()), checkIn: v.string(), checkOut: v.string(), guests: v.number(), note: v.optional(v.string()) },
  returns: v.id("resortBookings"),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const room = await ctx.db.get("rooms", args.roomId);
    if (!room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
    const name = args.guestName.trim();
    const phone = args.phone.trim();
    const note = args.note?.trim();
    const contact = bookingContact(phone, args.facebook);
    if (!name || name.length > 120 || phone.length > 40 || (note?.length ?? 0) > 500) throw new ConvexError({ code: "invalid_manual_guest" });
    assertStay(args.checkIn, args.checkOut);
    if (!Number.isInteger(args.guests) || args.guests < 1 || args.guests > room.capacity) throw new ConvexError({ code: "stay_guest_capacity" });
    if ((await stayAvailability(ctx, room, args.checkIn, args.checkOut)).some((day) => day.available === 0)) throw new ConvexError({ code: "stay_sold_out" });
    return await ctx.db.insert("resortBookings", { tenantId: resort.tenantId, resortId: resort._id, roomId: room._id, manualGuest: { name, phone }, contact, checkIn: args.checkIn, checkOut: args.checkOut, guests: args.guests, ...(note ? { message: note } : {}), stayPrice: stayQuote(resort, room, args.checkIn, args.checkOut), status: "requested", pickupBookingId: null });
  },
});

/** D-08: send an inquiry to any resort (the only option for pending and unverified ones). */
export const inquire = mutation({
  args: { resortId: v.id("resorts"), message: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "stays");
    const resort = await ctx.db.get("resorts", args.resortId);
    if (!resort || resort.tenantId !== me.tenantId) throw new ConvexError({ code: "unknown_resort" });
    const owner = await availableResortOwner(ctx, resort);
    if (!owner) throw new ConvexError({ code: "resort_not_on_kadao" });
    const message = args.message.trim();
    if (message.length === 0 || message.length > 500) throw new ConvexError({ code: "invalid_message" });
    await assertFewOpenRequests(ctx, me._id, resort._id);
    const today = localDate(Date.now());
    const id = await ctx.db.insert("resortBookings", {
      tenantId: resort.tenantId, resortId: resort._id, roomId: null, touristId: me._id,
      checkIn: today, checkOut: today, status: "inquiry", pickupBookingId: null, message,
    });
    await notifyProfile(ctx, owner._id, resort.tenantId, "New inquiry", message.slice(0, 120));
    return id;
  },
});

/** A place can still confirm on the check-in day itself, so that day's end is the latest. */
const stayAnswerBy = (askedAt: number, checkIn: string) => answerBy(askedAt, Date.parse(`${addDays(checkIn, 1)}T00:00:00+08:00`));

async function presentStay(ctx: QueryCtx, b: Doc<"resortBookings">) {
  const resort = await ctx.db.get("resorts", b.resortId);
  const room = b.roomId ? await ctx.db.get("rooms", b.roomId) : null;
  return {
    _id: b._id, status: b.status, checkIn: b.checkIn, checkOut: b.checkOut, message: b.message ?? null, reply: b.reply ?? null,
    resortName: resort?.name ?? "", roomName: room?.name ?? null, nightlyRate: room?.nightlyRate ?? null,
    canCancel: b.completedAt === undefined && b.checkIn >= localDate(Date.now()) && !b.pickupBookingId && b.chargeId === undefined &&
      (b.status === "requested" || b.status === "confirmed"),
    closed: b.closed ?? null, answerBy: b.status === "requested" && !b.manualGuest ? stayAnswerBy(b._creationTime, b.checkIn) : null,
    guests: b.guests ?? null, completedAt: b.completedAt ?? null, stayPrice: b.stayPrice ?? null,
    nights: b.roomId ? nights(b.checkIn, b.checkOut) : null, pickupBookingId: b.pickupBookingId,
    resortKind: resort?.stayType ?? "resort",
    stayQuote: b.stayQuote ?? null,
    depositPaid: b.chargeId !== undefined,
    depositDue: b.status === "confirmed" && b.stayQuote !== undefined && b.chargeId === undefined && b.completedAt === undefined && b.checkIn >= localDate(Date.now()),
    /** Q22: the guest's latest refund request for a paid deposit, if any. */
    refund: b.chargeId ? await latestStayRefund(ctx, b._id) : null,
  };
}

/** One of the tourist's stays (checkout and detail). */
export const getStay = query({
  args: { resortBookingId: v.id("resortBookings") },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "stay_not_found" });
    const charge = b.chargeId ? await ctx.db.get("gatewayCharges", b.chargeId) : null;
    const payBy = charge ? null : stayPayBy(b, (await configToday(ctx, b.tenantId)).stays.payWithinHours);
    return { ...(await presentStay(ctx, b)), payBy, payment: charge ? { method: charge.method, reference: charge.reference, charged: charge.charged, creditApplied: charge.creditApplied } : null };
  },
});

/**
 * P2-04: after the resort confirms, the tourist secures the stay with the deposit + Kadao's fee,
 * paid through the gateway split (deposit to the resort, fee to Kadao); the rest is paid at check-in.
 */
export const payStayDeposit = idempotentMutation("resorts.payStayDeposit", {
  permission: "booking:create",
  args: { resortBookingId: v.id("resortBookings"), method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("card")), simulateFailure: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "stay_not_found" });
    return await payStay(ctx, me, b, args);
  },
});

/** When an unpaid confirmed stay stops waiting for its deposit (older stays without confirmedAt: check-in). */
export const stayPayBy = (b: Doc<"resortBookings">, payWithinHours: number) =>
  b.confirmedAt === undefined ? null : b.confirmedAt + payWithinHours * 3_600_000;

/** Checks a stay deposit can be paid now; returns the place and what is due. */
export async function stayPayable(ctx: QueryCtx, b: Doc<"resortBookings">, opts: { submittedInTime?: boolean } = {}) {
  if (b.chargeId) throw new ConvexError({ code: "already_paid" });
  if (b.status !== "confirmed" || !b.stayQuote) throw new ConvexError({ code: "deposit_not_due" });
  // Past check-in (or completed), the guest pays the place directly.
  if (b.completedAt !== undefined || b.checkIn < localDate(Date.now())) throw new ConvexError({ code: "deposit_window_closed" });
  const { stays } = await configToday(ctx, b.tenantId);
  const payBy = stayPayBy(b, stays.payWithinHours);
  if (!opts.submittedInTime && payBy !== null && Date.now() >= payBy) throw new ConvexError({ code: "deposit_window_closed" });
  const resort = (await ctx.db.get("resorts", b.resortId))!;
  // The place must still be on Kadao (owner active) to take the guest's money.
  if (!(await availableResortOwner(ctx, resort))) throw new ConvexError({ code: "resort_not_on_kadao" });
  return { resort, businessShare: b.stayQuote.deposit, kadaoFee: b.stayQuote.bookingFee };
}

/** Pays a stay deposit: from the demo checkout, or when an admin confirms the guest's QR payment. */
export async function payStay(ctx: MutationCtx, me: Doc<"profiles">, b: Doc<"resortBookings">, args: {
  method: GatewayMethod; simulateFailure?: boolean; manual?: ManualCharge;
}) {
    const { resort, businessShare, kadaoFee } = await stayPayable(ctx, b, { submittedInTime: args.manual !== undefined });
    const result = await chargeWithSplit(ctx, {
      tenantId: b.tenantId, profileId: me._id, subject: { kind: "stay", id: b._id }, business: { kind: "resort", id: resort._id },
      method: args.method, businessShare, kadaoFee, code: b._id.slice(-6).toUpperCase(),
      simulateFailure: args.simulateFailure, manual: args.manual,
    });
    if (result.status === "failed") return { status: "failed" as const };
    // Q22: the deposit is held until the stay is completed, so a refund the admin approves can still
    // go back to the guest. It is released when the place marks the stay completed, or automatically
    // a few days after check-out.
    await ctx.db.patch("resortBookings", b._id, { chargeId: result.chargeId });
    const { stays } = await configToday(ctx, b.tenantId);
    await ctx.scheduler.runAt(Date.parse(`${b.checkOut}T12:00:00+08:00`) + stays.settleDays * DAY_MS, internal.resorts.settleStayDeposit, { resortBookingId: b._id });
    if (resort.ownerId) await notifyProfile(ctx, resort.ownerId, resort.tenantId, "Deposit paid", `The guest paid the deposit for ${b.checkIn} to ${b.checkOut}. The rest is paid at check-in.`);
    return { status: "paid" as const, reference: result.reference, charged: result.charged, creditApplied: result.creditApplied };
}

/**
 * A confirmed stay whose deposit was not paid in time is cancelled and its dates freed. A QR payment
 * still waiting for the admin keeps it (the guest paid in time).
 */
export const expireUnpaidStay = internalMutation({
  args: { resortBookingId: v.id("resortBookings") },
  returns: v.null(),
  handler: async (ctx, { resortBookingId }) => {
    const b = await ctx.db.get("resortBookings", resortBookingId);
    if (!b || b.status !== "confirmed" || b.chargeId || b.completedAt !== undefined || !b.stayQuote || b.manualGuest) return null;
    if (await manualPaymentWaiting(ctx, b._id)) return null;
    const { stays } = await configToday(ctx, b.tenantId);
    const payBy = stayPayBy(b, stays.payWithinHours);
    if (payBy === null) return null;
    if (Date.now() < payBy) {
      await ctx.scheduler.runAt(payBy, internal.resorts.expireUnpaidStay, { resortBookingId });
      return null;
    }
    await ctx.db.patch("resortBookings", b._id, { status: "cancelled" });
    const resort = await ctx.db.get("resorts", b.resortId);
    if (b.touristId) await notifyProfile(ctx, b.touristId, b.tenantId, "Stay cancelled: deposit not paid", `${resort?.name ?? "The place"}, ${b.checkIn} to ${b.checkOut}. The deposit was not paid in time, so the dates were freed. You can request them again.`);
    if (resort?.ownerId) await notifyProfile(ctx, resort.ownerId, b.tenantId, "Unpaid stay cancelled", `${b.checkIn} to ${b.checkOut}: the guest did not pay the deposit in time. The dates are free again.`);
    return null;
  },
});

/** The tourist's resort requests and inquiries. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(50);
    return await Promise.all(rows.map((stay) => presentGuestStay(ctx, stay)));
  },
});

// ───────────────────────── resort owner (web console) ─────────────────────────

async function presentGuestStay(ctx: QueryCtx, stay: Doc<"resortBookings">) {
  const review = await ctx.db.query("stayReviews").withIndex("by_stayId", (q) => q.eq("stayId", stay._id)).unique();
  return {
    ...(await presentStay(ctx, stay)), resortId: stay.resortId, reviewStatus: review?.status ?? null,
    canReview: !review && stayHasEnded(stay, localDate(Date.now())),
  };
}

export const myStayPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const me = await requirePermission(ctx, "booking:create");
    const result = await ctx.db.query("resortBookings")
      .withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc")
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25) });
    return { ...result, page: await Promise.all(result.page.map((stay) => presentGuestStay(ctx, stay))) };
  },
});

export async function ownResort(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "resort:manage_listing");
  const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
  if (!resort) throw new ConvexError({ code: "no_resort_listing" });
  return { me, resort };
}

export const setLocation = mutation({
  args: { location: v.union(v.object({ lat: v.number(), lng: v.number() }), v.null()) },
  returns: v.null(),
  handler: async (ctx, { location }) => {
    const { resort } = await ownResort(ctx);
    if (location && (!Number.isFinite(location.lat) || !Number.isFinite(location.lng)
        || Math.abs(location.lat) > 90 || Math.abs(location.lng) > 180)) {
      throw new ConvexError({ code: "invalid_resort_location" });
    }
    await ctx.db.patch("resorts", resort._id, { location: location ?? undefined });
    return null;
  },
});

/** The place's own deposit for online bookings, as a whole percent (0 = no deposit, only Kadao's fee). */
export const setDepositPercent = mutation({
  args: { depositPercent: v.number() },
  returns: v.null(),
  handler: async (ctx, { depositPercent }) => {
    const { resort } = await ownResort(ctx);
    if (!Number.isInteger(depositPercent) || depositPercent < 0 || depositPercent > 100) throw new ConvexError({ code: "invalid_deposit_percent" });
    await ctx.db.patch("resorts", resort._id, { depositPercent });
    return null;
  },
});

/** Payout details are private to the property owner. A change holds payouts 48 hours and tells the owner and the admins. */
export const setPayoutAccount = mutation({
  args: { method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, resort } = await ownResort(ctx);
    await changePayoutAccount(ctx, me, { kind: "resort", doc: resort }, args);
    return null;
  },
});

/** D-08: the owner's listing, rooms and guest requests. */
export const dashboard = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const requests = [];
    for (const status of ["requested", "inquiry", "confirmed", "declined"] as const) {
      const rows = await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", resort._id).eq("status", status)).order("desc").take(50);
      for (const b of rows) {
        requests.push(await presentOwnerStay(ctx, b));
      }
    }
    const tier = verificationTier(resort.permit, args.onDate);
    return {
      resort: { _id: resort._id, name: resort.name, description: resort.description, rating: resort.rating, tier, permit: resort.permit, location: resort.location ?? null, stayType: resort.stayType ?? "resort", promos: resort.promos ?? [], depositPercent: resort.depositPercent ?? null, payoutAccount: resort.payoutAccount ?? null, photoCount: resort.gallery?.length ?? 0, demoMedia: resort.demoMedia ?? null, profilePhotoId: resort.profilePhotoId ?? null, gallery: (await Promise.all((resort.gallery ?? []).map(async (id) => ({ id, url: await ctx.storage.getUrl(id) })))).filter((photo): photo is { id: Id<"_storage">; url: string } => photo.url !== null) },
      rooms: await Promise.all(rooms.map(async (r) => ({ _id: r._id, name: r.name, nightlyRate: r.nightlyRate, capacity: r.capacity, units: r.units ?? 1, description: r.description ?? "", photos: (await Promise.all((r.photos ?? []).map((id) => ctx.storage.getUrl(id)))).filter((url): url is string => url !== null) }))),
      requests,
    };
  },
});

async function presentOwnerStay(ctx: QueryCtx, stay: Doc<"resortBookings">) {
  const guest = stay.touristId ? await ctx.db.get("profiles", stay.touristId) : null;
  const pickup = stay.pickupBookingId ? await ctx.db.get("bookings", stay.pickupBookingId) : null;
  return { ...(await presentStay(ctx, stay)), guestFirstName: stay.manualGuest?.name ?? guest?.name.split(" ")[0] ?? "Guest", guestName: stay.manualGuest?.name ?? guest?.name ?? "Guest", guestPhone: stay.contact?.phone ?? (stay.manualGuest?.phone || guest?.phone || null), guestFacebook: stay.contact?.facebook ?? null, isManual: !!stay.manualGuest, pickupStatus: pickup?.status ?? null };
}

export const confirmedStayPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const { resort } = await ownResort(ctx);
    const result = await ctx.db.query("resortBookings")
      .withIndex("by_resortId_and_status", (q) => q.eq("resortId", resort._id).eq("status", "confirmed"))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25) });
    return { ...result, page: await Promise.all(result.page.map((stay) => presentOwnerStay(ctx, stay))) };
  },
});

/** D-08: confirm or decline a booking request. */
export const respond = mutation({
  args: { resortBookingId: v.id("resortBookings"), confirm: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.resortId !== resort._id) throw new ConvexError({ code: "request_not_found" });
    if (b.status !== "requested") throw new ConvexError({ code: "already_answered" });
    if (args.confirm) {
      assertStay(b.checkIn, b.checkOut);
      if (!b.manualGuest && !canBookOnline(verificationTier(resort.permit, b.checkOut))) throw new ConvexError({ code: "inquiry_only" });
      const room = b.roomId ? await ctx.db.get("rooms", b.roomId) : null;
      if (!room || (b.guests ?? 1) > room.capacity) throw new ConvexError({ code: "stay_guest_capacity" });
      if ((await stayAvailability(ctx, room, b.checkIn, b.checkOut)).some((day) => day.available === 0)) {
        throw new ConvexError({ code: "stay_sold_out" });
      }
    }
    const confirmedAt = Date.now();
    await ctx.db.patch("resortBookings", b._id, args.confirm ? { status: "confirmed", confirmedAt } : { status: "declined" });
    if (args.confirm && b.touristId && !b.manualGuest && b.stayQuote) {
      const { stays } = await configToday(ctx, b.tenantId);
      await ctx.scheduler.runAt(confirmedAt + stays.payWithinHours * 3_600_000, internal.resorts.expireUnpaidStay, { resortBookingId: b._id });
    }
    if (b.touristId) await notifyProfile(ctx, b.touristId, b.tenantId, args.confirm ? `${resort.name} confirmed your stay` : `${resort.name} cannot take your booking`, `${b.checkIn} to ${b.checkOut}.`);
    return null;
  },
});

export const cancelStay = mutation({
  args: { resortBookingId: v.id("resortBookings") },
  returns: v.null(),
  handler: async (ctx, { resortBookingId }) => {
    const guest = await requirePermission(ctx, "booking:create");
    const stay = await ctx.db.get("resortBookings", resortBookingId);
    if (!stay || stay.touristId !== guest._id || stay.tenantId !== guest.tenantId) {
      throw new ConvexError({ code: "request_not_found" });
    }
    if (stay.status === "cancelled") return null;
    if ((stay.status !== "requested" && stay.status !== "confirmed") || stay.completedAt !== undefined ||
        stay.checkIn < localDate(Date.now()) || stay.pickupBookingId) {
      throw new ConvexError({ code: "stay_cancellation_unavailable" });
    }
    // A paid deposit is cancelled only through a refund request the admin approves (Q22, stayRefunds.ts).
    if (stay.chargeId !== undefined) throw new ConvexError({ code: "stay_deposit_paid" });
    if (await manualPaymentWaiting(ctx, stay._id)) throw new ConvexError({ code: "manual_payment_pending" });
    const resort = await ctx.db.get("resorts", stay.resortId);
    await ctx.db.patch("resortBookings", stay._id, { status: "cancelled" });
    if (resort?.ownerId) {
      await notifyProfile(ctx, resort.ownerId, stay.tenantId, "Guest cancelled a stay", `${stay.checkIn} to ${stay.checkOut}.`);
    }
    return null;
  },
});

/** The place cannot host a confirmed stay (repairs, double booking): the guest gets everything paid online back. */
export const cancelByPlace = mutation({
  args: { resortBookingId: v.id("resortBookings"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, resort } = await ownResort(ctx);
    const stay = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!stay || stay.resortId !== resort._id) throw new ConvexError({ code: "request_not_found" });
    if (stay.status !== "confirmed" || stay.completedAt !== undefined || stay.checkIn < localDate(Date.now())) throw new ConvexError({ code: "cannot_cancel", status: stay.status });
    // A driver may already be on the way to this guest.
    if (stay.pickupBookingId) throw new ConvexError({ code: "stay_has_pickup" });
    if (await manualPaymentWaiting(ctx, stay._id)) throw new ConvexError({ code: "customer_payment_pending" });
    const reason = args.reason.trim();
    if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
    const refund = stay.chargeId ? await refundInFull(ctx, stay.chargeId) : null;
    // The guest had asked for the deposit back: this answers it.
    const asked = await openStayRefund(ctx, stay._id);
    if (asked && refund) await ctx.db.patch("stayRefundRequests", asked._id, { status: "approved", decidedBy: me._id, decidedAt: Date.now(), note: reason, amount: refund.toMethod + refund.toCredit });
    await ctx.db.patch("resortBookings", stay._id, { status: "cancelled", closed: { by: "partner", reason } });
    if (stay.touristId) {
      await notifyProfile(ctx, stay.touristId, stay.tenantId, "The place cancelled your stay", `${resort.name} cancelled ${stay.checkIn} to ${stay.checkOut}: ${reason}${refund ? ` ${refundSentence(refund)}` : ""}`);
    }
    await audit(ctx, { tenantId: stay.tenantId, actorId: me._id, action: "stay.cancelled_by_place", entity: "resortBookings", entityId: stay._id, detail: reason });
    return null;
  },
});

/** Nobody answered by the deadline (core answerBy): the guest is told, so they can book somewhere else in time. */
export const closeUnanswered = internalMutation({
  args: { resortBookingId: v.id("resortBookings") },
  returns: v.null(),
  handler: async (ctx, { resortBookingId }) => {
    const stay = await ctx.db.get("resortBookings", resortBookingId);
    if (stay?.status !== "requested") return null;
    await ctx.db.patch("resortBookings", stay._id, { status: "declined", closed: { by: "no_answer" } });
    const resort = await ctx.db.get("resorts", stay.resortId);
    const dates = `${stay.checkIn} to ${stay.checkOut}`;
    if (stay.touristId) await notifyProfile(ctx, stay.touristId, stay.tenantId, "The place did not answer", `${resort?.name ?? "The place"} did not answer your request for ${dates}, so it was closed. You paid nothing. Try another place.`);
    if (resort?.ownerId) await notifyProfile(ctx, resort.ownerId, stay.tenantId, "Booking request closed", `You did not answer the request for ${dates} in time.`);
    return null;
  },
});

export const completeStay = mutation({
  args: { resortBookingId: v.id("resortBookings") },
  returns: v.null(),
  handler: async (ctx, { resortBookingId }) => {
    const { resort } = await ownResort(ctx);
    const stay = await ctx.db.get("resortBookings", resortBookingId);
    if (!stay || stay.resortId !== resort._id) throw new ConvexError({ code: "request_not_found" });
    const now = Date.now();
    if (stay.status !== "confirmed" || stay.checkOut > localDate(now)) {
      throw new ConvexError({ code: "stay_completion_unavailable" });
    }
    // The admin decides an open refund request first (the deposit must still be there to give back).
    if (await openStayRefund(ctx, stay._id)) throw new ConvexError({ code: "stay_refund_pending" });
    if (stay.completedAt === undefined) await ctx.db.patch("resortBookings", stay._id, { completedAt: now });
    // The stay happened: the held deposit goes to the place.
    if (stay.chargeId) await releaseToBusiness(ctx, stay.chargeId);
    return null;
  },
});

/** Releases a deposit still held after check-out when the place never marked the stay completed. */
export const settleStayDeposit = internalMutation({
  args: { resortBookingId: v.id("resortBookings") },
  returns: v.null(),
  handler: async (ctx, { resortBookingId }) => {
    const stay = await ctx.db.get("resortBookings", resortBookingId);
    if (!stay?.chargeId || stay.status !== "confirmed") return null;
    // Wait for the admin to decide an open refund request; check again a day later.
    if (await openStayRefund(ctx, stay._id)) {
      await ctx.scheduler.runAfter(DAY_MS, internal.resorts.settleStayDeposit, { resortBookingId });
      return null;
    }
    await releaseToBusiness(ctx, stay.chargeId);
    // Closed for the place, so the guest can review the stay.
    if (stay.completedAt === undefined) await ctx.db.patch("resortBookings", stay._id, { completedAt: Date.now() });
    return null;
  },
});

/** D-08: the owner answers an inquiry; the tourist gets it as a notification and under Your requests. */
export const replyInquiry = mutation({
  args: { resortBookingId: v.id("resortBookings"), reply: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.resortId !== resort._id || b.status !== "inquiry") throw new ConvexError({ code: "request_not_found" });
    if (b.reply) throw new ConvexError({ code: "already_answered" });
    const reply = args.reply.trim();
    if (reply.length === 0 || reply.length > 1000) throw new ConvexError({ code: "invalid_message" });
    await ctx.db.patch("resortBookings", b._id, { reply });
    if (b.touristId) await notifyProfile(ctx, b.touristId, b.tenantId, `${resort.name} replied`, reply.slice(0, 160));
    return null;
  },
});

/**
 * D-08: book a pick-up for a confirmed guest: a private one-way ride from the terminal to the resort
 * at Kadao's rates, offered to drivers at once. The resort pays the full price: it is added to what the
 * resort owes Kadao once the trip is done (lib/resortPickup.ts).
 */
export const requestPickup = mutation({
  args: { resortBookingId: v.id("resortBookings") },
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    await requirePermission(ctx, "resort:request_pickup");
    await requireOpenService(ctx, resort.tenantId, "rides");
    const stay = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!stay || stay.resortId !== resort._id) throw new ConvexError({ code: "request_not_found" });
    if (stay.status !== "confirmed") throw new ConvexError({ code: "pickup_needs_confirmed_booking" });
    if (!stay.touristId) throw new ConvexError({ code: "pickup_requires_guest_account" });
    if (stay.pickupBookingId) throw new ConvexError({ code: "pickup_already_requested" });
    // The pick-up is dispatched at once, so it is only for a guest arriving today.
    if (stay.checkIn !== localDate(Date.now())) throw new ConvexError({ code: "pickup_only_on_check_in_day", checkIn: stay.checkIn });
    if (!resort.location && !resort.fareDestinationSlug) throw new ConvexError({ code: "resort_has_no_fare_zone" });

    // Priced like any private ride (one way from the town center, Kadao's rate card) and paid in full by
    // the resort, so the driver collects no cash and is paid their share by Kadao.
    const { card } = await rateCardFor(ctx, resort.tenantId);
    const vehicle = firstBookableVehicle(card);
    if (!vehicle) throw new ConvexError({ code: "vehicle_coming_soon" });
    const to = resort.location ? `resort:${resort._id}` : resort.fareDestinationSlug!;
    // The town center is the pick-up's starting point; create it if this is the town's first booking.
    const terminal = await dispatchAreaFor(ctx, resort.tenantId);
    const priced = await priceCharter(ctx, resort.tenantId, { vehicle, tripType: "one_way", from: terminalPlace, to });
    const fields = charterBookingFields(priced, { vehicle, tripType: "one_way" });

    const bookingId = await ctx.db.insert("bookings", {
      tenantId: resort.tenantId,
      touristId: stay.touristId,
      terminalId: terminal._id,
      kind: "ride",
      status: "offering",
      pickup: priced.origin.name,
      pickupPlace: priced.origin.id,
      ...(priced.origin.location ? { pickupLocation: priced.origin.location } : {}),
      ...(priced.destination?.location ? { dropoffLocation: priced.destination.location } : {}),
      destinationSlug: to,
      tourId: null,
      ...fields,
      driverId: null,
      tripCode: await uniqueTripCode(ctx, resort.tenantId),
      requestedByResortId: resort._id,
      dropoffName: resort.name,
    });
    await ctx.db.insert("payments", {
      tenantId: resort.tenantId, bookingId, profileId: stay.touristId, method: "resort", amount: fields.quote.total, creditApplied: 0,
      // Billed to the resort once the pick-up is earned (lib/resortPickup.ts), not charged now.
      reference: `RESORT-${resort._id.slice(-6).toUpperCase()}`, status: "paid",
    });
    await ctx.db.patch("resortBookings", stay._id, { pickupBookingId: bookingId });
    const booking = await ctx.db.get("bookings", bookingId);
    if (booking) await startDispatch(ctx, booking);
    return bookingId;
  },
});

const stayType = v.union(v.literal("resort"), v.literal("hotel"), v.literal("transient"));
const stayRange = { checkIn: v.string(), checkOut: v.string() };
const resortRoom = { resortId: v.id("resorts"), roomId: v.id("rooms") };

async function findStayRoom(ctx: QueryCtx, { resortId, roomId }: { resortId: Id<"resorts">; roomId: Id<"rooms"> }) {
  const [resort, room] = await Promise.all([ctx.db.get("resorts", resortId), ctx.db.get("rooms", roomId)]);
  if (!resort || !room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
  return { resort, room };
}

export const availability = query({
  args: { ...resortRoom, ...stayRange },
  handler: async (ctx, args) => {
    const { room } = await findStayRoom(ctx, args);
    if (!(await canBrowseService(ctx, await ctx.db.get("tenants", room.tenantId), "stays"))) return [];
    const from = Date.parse(args.checkIn);
    const until = Date.parse(args.checkOut);
    if (!isStayDate(args.checkIn) || !isStayDate(args.checkOut) || until <= from || until - from > 62 * DAY_MS) {
      throw new ConvexError({ code: "invalid_dates" });
    }
    return (await stayAvailability(ctx, room, args.checkIn, args.checkOut, PUBLIC_INVENTORY_READ_LIMIT))
      .map((day) => ({ date: day.date, available: day.date < localDate(Date.now()) ? 0 : day.available }));
  },
});

export const quoteStay = query({
  args: { ...resortRoom, ...stayRange, promoId: selectedPromotion },
  handler: async (ctx, args) => {
    const { resort, room } = await findStayRoom(ctx, args);
    if (!(await canBrowseService(ctx, await ctx.db.get("tenants", resort.tenantId), "stays"))) return null;
    if (!isStayDate(args.checkIn) || !isStayDate(args.checkOut) || args.checkIn < localDate(Date.now()) ||
        nights(args.checkIn, args.checkOut) < 1 || nights(args.checkIn, args.checkOut) > MAX_STAY_NIGHTS) return null;
    const days = await stayAvailability(ctx, room, args.checkIn, args.checkOut, PUBLIC_INVENTORY_READ_LIMIT);
    const { price, eligiblePromoIds, promotionUnavailable } = await promotionQuote(ctx, resort, room, await optionalProfile(ctx), args);
    return { ...price, eligiblePromoIds, promotionUnavailable, available: days.every((day) => day.available > 0) };
  },
});

export const saveListing = mutation({
  args: { stayType, name: v.string(), description: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const name = args.name.trim();
    const description = args.description.trim();
    if (!name || name.length > 120 || description.length > 2_000) throw new ConvexError({ code: "invalid_stay_listing" });
    await ctx.db.patch("resorts", resort._id, { stayType: args.stayType, name, description });
    return null;
  },
});

export const saveRoom = mutation({
  args: { roomId: v.optional(v.id("rooms")), name: v.string(), description: v.string(), nightlyRate: v.number(), capacity: v.number(), units: v.number() },
  returns: v.id("rooms"),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const name = args.name.trim();
    const description = args.description.trim();
    if (!name || name.length > 100 || description.length > 1_000 || !Number.isSafeInteger(args.nightlyRate) || args.nightlyRate < 0 || args.nightlyRate > 50_000_000 ||
        !Number.isInteger(args.capacity) || args.capacity < 1 || args.capacity > 50 || !Number.isInteger(args.units) || args.units < 1 || args.units > MAX_ROOM_UNITS) {
      throw new ConvexError({ code: "invalid_stay_room" });
    }
    const roomFields = { name, description, nightlyRate: args.nightlyRate, capacity: args.capacity, units: args.units };
    if (args.roomId) {
      const room = await ctx.db.get("rooms", args.roomId);
      if (!room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
      await assertRoomCommitments(ctx, room, args.units, args.capacity, localDate(Date.now()));
      await ctx.db.patch("rooms", room._id, roomFields);
      return room._id;
    } else {
      const existing = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
      if (existing.length >= 50) throw new ConvexError({ code: "stay_room_limit" });
      return await ctx.db.insert("rooms", { tenantId: resort.tenantId, resortId: resort._id, ...roomFields });
    }
  },
});

export const addPromo = mutation({
  args: { name: v.string(), percent: v.number(), flatAmount: v.optional(v.number()), roomId: v.optional(v.id("rooms")), from: v.string(), through: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const name = args.name.trim();
    const promos = resort.promos ?? [];
    if (!name || name.length > 100 || !Number.isInteger(args.percent) || (args.flatAmount === undefined ? args.percent < 1 || args.percent > 100 : args.percent !== 0 || !Number.isSafeInteger(args.flatAmount) || args.flatAmount < 1 || args.flatAmount > 50000000) ||
        !isStayDate(args.from) || !isStayDate(args.through) || args.from < localDate(Date.now()) || args.through < args.from || promos.length >= 20) {
      throw new ConvexError({ code: "invalid_stay_promo" });
    }
    if (args.roomId) {
      const room = await ctx.db.get("rooms", args.roomId);
      if (!room || room.resortId !== resort._id) throw new ConvexError({ code: "invalid_stay_promo" });
    }
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await ctx.db.patch("resorts", resort._id, { promos: [...promos, { ...args, name, id }] });
    return null;
  },
});

export const removePromo = mutation({
  args: { id: v.string() },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { resort } = await ownResort(ctx);
    await ctx.db.patch("resorts", resort._id, { promos: (resort.promos ?? []).filter((promo) => promo.id !== id) });
    return null;
  },
});

const photoInput = v.array(v.object({ bytes: v.bytes(), mime: v.string() }));

function matchesPhoto(bytes: Uint8Array, mime: string) {
  if (mime === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  if (mime === "image/webp") return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

async function withStayPhotos(ctx: ActionCtx, photos: { bytes: ArrayBuffer; mime: string }[], limit: number, commit: (ids: Id<"_storage">[]) => Promise<null>) {
  if (photos.length > limit || photos.some((photo) => photo.bytes.byteLength > 900_000 || !matchesPhoto(new Uint8Array(photo.bytes), photo.mime))) {
    throw new ConvexError({ code: "invalid_stay_photos" });
  }
  const ids: Id<"_storage">[] = [];
  if (photos.length > 0) {
    await ctx.runMutation(internal.media.reserveUpload, { bytes: photos.reduce((total, photo) => total + photo.bytes.byteLength, 0) });
  }
  try {
    for (const photo of photos) ids.push(await ctx.storage.store(new Blob([photo.bytes], { type: photo.mime })));
    return await commit(ids);
  } catch (error) {
    await Promise.allSettled(ids.map((id) => ctx.storage.delete(id)));
    throw error;
  }
}

export const galleryAccess = internalQuery({
  args: {},
  handler: async (ctx) => (await ownResort(ctx)).resort._id,
});

export const commitGallery = internalMutation({
  args: { resortId: v.id("resorts"), photos: v.array(v.id("_storage")) },
  returns: v.null(),
  handler: async (ctx, { resortId, photos }) => {
    const { resort } = await ownResort(ctx);
    if (resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
    await ctx.db.patch("resorts", resort._id, { gallery: photos, profilePhotoId: undefined });
    for (const id of resort.gallery ?? []) await ctx.storage.delete(id);
    return null;
  },
});

export const replaceGallery = action({
  args: { photos: photoInput },
  returns: v.null(),
  handler: async (ctx, { photos }): Promise<null> => {
    const resortId: Id<"resorts"> = await ctx.runQuery(internal.resorts.galleryAccess, {});
    return await withStayPhotos(ctx, photos, 4, (ids) => ctx.runMutation(internal.resorts.commitGallery, { resortId, photos: ids }));
  },
});

export const roomPhotoAccess = internalQuery({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const { resort } = await ownResort(ctx);
    const room = await ctx.db.get("rooms", roomId);
    if (!room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
    return room._id;
  },
});

export const commitRoomPhotos = internalMutation({
  args: { roomId: v.id("rooms"), photos: v.array(v.id("_storage")) },
  returns: v.null(),
  handler: async (ctx, { roomId, photos }) => {
    const { resort } = await ownResort(ctx);
    const room = await ctx.db.get("rooms", roomId);
    if (!room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
    await ctx.db.patch("rooms", roomId, { photos });
    for (const id of room.photos ?? []) await ctx.storage.delete(id);
    return null;
  },
});

export const replaceRoomPhotos = action({
  args: { roomId: v.id("rooms"), photos: photoInput },
  returns: v.null(),
  handler: async (ctx, { roomId, photos }): Promise<null> => {
    await ctx.runQuery(internal.resorts.roomPhotoAccess, { roomId });
    return await withStayPhotos(ctx, photos, 4, (ids) => ctx.runMutation(internal.resorts.commitRoomPhotos, { roomId, photos: ids }));
  },
});

export const appendGalleryPhotos = internalMutation({
  args: { resortId: v.id("resorts"), photos: v.array(v.id("_storage")) },
  returns: v.null(),
  handler: async (ctx, { resortId, photos }) => {
    const { resort } = await ownResort(ctx);
    if (resort._id !== resortId) throw new ConvexError({ code: "unknown_resort" });
    const gallery = resort.gallery ?? [];
    if (gallery.length + photos.length > 20) throw new ConvexError({ code: "stay_gallery_limit" });
    await ctx.db.patch("resorts", resort._id, { gallery: [...gallery, ...photos] });
    return null;
  },
});

export const addGalleryPhotos = action({
  args: { photos: photoInput },
  returns: v.null(),
  handler: async (ctx, { photos }): Promise<null> => {
    const resortId: Id<"resorts"> = await ctx.runQuery(internal.resorts.galleryAccess, {});
    return await withStayPhotos(ctx, photos, 4, (ids) => ctx.runMutation(internal.resorts.appendGalleryPhotos, { resortId, photos: ids }));
  },
});

export const setProfilePhoto = mutation({
  args: { photoId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { photoId }) => {
    const { resort } = await ownResort(ctx);
    if (!(resort.gallery ?? []).includes(photoId)) throw new ConvexError({ code: "invalid_stay_photo" });
    await ctx.db.patch("resorts", resort._id, { profilePhotoId: photoId });
    return null;
  },
});

function stayHasEnded(stay: Pick<Doc<"resortBookings">, "status" | "checkOut" | "completedAt">, today: string) {
  return stay.status === "confirmed" && stay.completedAt !== undefined && stay.checkOut <= today;
}

async function reviewableStay(ctx: QueryCtx, stayId: Id<"resortBookings">) {
  const me = await requirePermission(ctx, "booking:review");
  const stay = await ctx.db.get("resortBookings", stayId);
  if (!stay || stay.touristId !== me._id || stay.tenantId !== me.tenantId ||
      !stayHasEnded(stay, localDate(Date.now()))) throw new ConvexError({ code: "stay_review_unavailable" });
  const existing = await ctx.db.query("stayReviews").withIndex("by_stayId", (q) => q.eq("stayId", stayId)).unique();
  if (existing) throw new ConvexError({ code: "stay_already_reviewed" });
  return { me, stay };
}

export const reviewAccess = internalQuery({
  args: { stayId: v.id("resortBookings") },
  returns: v.null(),
  handler: async (ctx, { stayId }) => { await reviewableStay(ctx, stayId); return null; },
});

const reviewFields = { stayId: v.id("resortBookings"), rating: v.number(), comment: v.string() };

export const commitStayReview = internalMutation({
  args: { ...reviewFields, photos: v.array(v.id("_storage")) },
  returns: v.null(),
  handler: async (ctx, { stayId, rating, comment, photos }) => {
    const { me, stay } = await reviewableStay(ctx, stayId);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment.trim() || comment.length > 2_000) throw new ConvexError({ code: "invalid_stay_review" });
    await ctx.db.insert("stayReviews", { tenantId: me.tenantId, resortId: stay.resortId, stayId,
      authorId: me._id, rating, comment: comment.trim(), photos, status: "pending" });
    return null;
  },
});

export const submitStayReview = action({
  args: { ...reviewFields, photos: photoInput },
  returns: v.null(),
  handler: async (ctx, { photos, ...review }): Promise<null> => {
    await ctx.runQuery(internal.resorts.reviewAccess, { stayId: review.stayId });
    return await withStayPhotos(ctx, photos, 3, (ids) => ctx.runMutation(internal.resorts.commitStayReview, { ...review, photos: ids }));
  },
});

export async function presentStayReview(ctx: QueryCtx, review: Doc<"stayReviews">) {
  const photos = await Promise.all(review.photos.map((id) => ctx.storage.getUrl(id)));
  return { id: review._id, rating: review.rating, comment: review.comment, createdAt: review._creationTime,
    photos: photos.filter((url): url is string => url !== null), reply: review.reply ?? null, repliedAt: review.repliedAt ?? null };
}

export const approvedReviews = query({
  args: { resortId: v.id("resorts") },
  handler: async (ctx, { resortId }) => {
    const resort = await ctx.db.get("resorts", resortId);
    if (!resort || !(await canBrowseService(ctx, await ctx.db.get("tenants", resort.tenantId), "stays"))) return [];
    const rows = await ctx.db.query("stayReviews").withIndex("by_resortId_and_status", (q) => q.eq("resortId", resortId).eq("status", "approved")).order("desc").take(50);
    return await Promise.all(rows.map((row) => presentStayReview(ctx, row)));
  },
});

export const approvedReviewPage = query({
  args: { resortId: v.id("resorts"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { resortId, paginationOpts }) => {
    const resort = await ctx.db.get("resorts", resortId);
    if (!resort || !(await canBrowseService(ctx, await ctx.db.get("tenants", resort.tenantId), "stays"))) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const result = await ctx.db.query("stayReviews")
      .withIndex("by_resortId_and_status", (q) => q.eq("resortId", resortId).eq("status", "approved"))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 5) });
    return { ...result, page: await Promise.all(result.page.map((review) => presentStayReview(ctx, review))) };
  },
});

export const reviewQueue = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = await ctx.db.query("stayReviews").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "pending")).take(30);
    return await Promise.all(rows.map(async (row) => ({
      ...(await presentStayReview(ctx, row)),
      resort: (await ctx.db.get("resorts", row.resortId))?.name ?? "Listing removed",
      languageFlag: /\b(?:fuck|shit|putang\s+ina|gago|tangina)\b/i.test(row.comment),
    })));
  },
});

export const moderateReview = mutation({
  args: { id: v.id("stayReviews"), approve: v.boolean(), reason: v.optional(v.union(v.literal("spam"), v.literal("abuse"), v.literal("privacy"), v.literal("unrelated"))) },
  returns: v.null(),
  handler: async (ctx, { id, approve, reason }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const row = await ctx.db.get("stayReviews", id);
    if (!row || row.tenantId !== me.tenantId || row.status !== "pending" || (!approve && !reason)) throw new ConvexError({ code: "stay_review_unavailable" });
    const status = approve ? "approved" : "rejected";
    await ctx.db.patch("stayReviews", id, { status, moderationReason: approve ? undefined : reason });
    if (approve) {
      const resort = await ctx.db.get("resorts", row.resortId);
      if (!resort || resort.tenantId !== me.tenantId) throw new ConvexError({ code: "unknown_resort" });
      await ctx.db.patch("resorts", resort._id, {
        rating: (resort.rating * resort.ratingCount + row.rating) / (resort.ratingCount + 1),
        ratingCount: resort.ratingCount + 1,
      });
    }
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: `stay_review.${status}`, entity: "stayReviews", entityId: id, detail: approve ? "Published unchanged" : reason! });
    return null;
  },
});
