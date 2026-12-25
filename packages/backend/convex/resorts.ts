import { customerMayCancel, inServiceArea, mayFinishWithoutScan, needsCheckInScan, dayRange, isTrusted, partnerMayCancel, quoteStayTotal, serviceFee, verificationTier } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { optionalProfile, requirePermission } from "./lib/auth";
import { refundInFull, refundSentence, releaseToBusiness } from "./lib/gateway";
import { startDispatch, dispatchAreaFor, uniqueTripCode, newTripSecret } from "./lib/bookingRules";
import { canBrowseService, configToday, settingsInForce, requireOpenService } from "./lib/tenant";
import { assertRoomCommitments, isStayDate, MAX_ROOM_UNITS, MAX_STAY_NIGHTS, PUBLIC_INVENTORY_READ_LIMIT, stayAvailability, stayQuote } from "./lib/stayInventory";
import { DAY_MS, localDate } from "./lib/time";
import { idempotentMutation } from "./lib/idempotency";
import { openStayRefund } from "./stayRefunds";
import { asBusiness, changePayoutAccount } from "./lib/payoutAccount";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { charterBookingFields, firstBookableVehicle, priceCharter, rateCardFor, townDistance } from "./rideRates";
import { terminalPlace } from "./lib/rideRoutes";
import { notifyBooking } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { requireInTown, requireNotAboutMe, requireNotMyListing } from "./lib/town";
import { assertFewOpenRequests, assertStay, bookingContact, bookingPromotions, findStayRoom, nights, ownResort, payStay, presentGuestStay, presentOwnerStay, presentStay, presentStayReview, promotionQuote, reviewableStay, closedByScan, stayAnswerBy, stayFacts, stayPayBy } from "./lib/stays";
import { cancelReason, partnerLetDown } from "./lib/reliability";
import { storePhotos } from "./media";
import { payDeadlinePassed } from "./lib/deadlines";
import { listingContacts } from "./listingLeads";
import { answeringAccount } from "./lib/openToCustomers";

const selectedPromotion = v.optional(v.union(v.string(), v.null()));

export const get = query({
  args: { resortId: v.string(), onDate: v.string() },
  handler: async (ctx, args) => {
    const resortId = ctx.db.normalizeId("resorts", args.resortId);
    if (!resortId) return null;
    const resort = await ctx.db.get("resorts", resortId);
    if (!resort) return null;
    const tenant = await ctx.db.get("tenants", resort.tenantId);
    if (!tenant || !(await canBrowseService(ctx, tenant, "stays"))) return null;
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const owner = await answeringAccount(ctx, { kind: "resort", doc: resort });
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
      /** Estimated road km from the town center; 0 is in town, null without a map pin. */
      kmFromTown: (await townDistance(ctx, tenant))(resort.location),
      rating: resort.rating,
      ratingCount: resort.ratingCount,
      tier,
      trusted: tier === "verified" && isTrusted(true, resort.trustedUntil, localDate(Date.now())),
      // Listings without an owner account on Kadao have nobody to confirm a request or read an inquiry.
      // No permit is needed (decided 2026-12-17). Without rooms there is nothing to book: guests send an inquiry.
      canBookOnline: owner !== null && rooms.length > 0,
      canInquire: owner !== null,
      // Free listing (or its owner cannot answer): the place's own socials, reached through tracked links.
      contacts: owner === null ? listingContacts({ kind: "resort", doc: resort }) : null,
      /** No owner on Kadao yet: tourists can ask Kadao to pass on an inquiry (listingInquiries). */
      freeListing: resort.ownerId === null,
      rooms: await Promise.all(rooms.map(async (r) => ({ _id: r._id, name: r.name, nightlyRate: r.nightlyRate, capacity: r.capacity, units: r.units ?? 1, description: r.description ?? "", photos: (await Promise.all((r.photos ?? []).slice(0, 4).map((id) => ctx.storage.getUrl(id)))).filter((url): url is string => url !== null) }))),
    };
  },
});

/** D-08: request a booking. The resort confirms or declines. */
export const request = idempotentMutation("resorts.request", {
  permission: "booking:create",
  args: { resortId: v.id("resorts"), roomId: v.id("rooms"), checkIn: v.string(), checkOut: v.string(), guests: v.optional(v.number()), expectedTotal: v.optional(v.number()), contactPhone: v.optional(v.string()), contactFacebook: v.optional(v.string()), promoId: selectedPromotion },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "stays");
    const resort = await ctx.db.get("resorts", args.resortId);
    const room = await ctx.db.get("rooms", args.roomId);
    if (!resort || resort.tenantId !== me.tenantId || !room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
    requireNotMyListing(me, resort.ownerId);
    assertStay(args.checkIn, args.checkOut);
    const owner = await answeringAccount(ctx, { kind: "resort", doc: resort });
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
    const deposit = quoteStayTotal({ stayTotal: stayPrice.total, nights: nights(args.checkIn, args.checkOut), depositPercent: resort.depositPercent ?? config.fees.depositPercent, bookingFee: serviceFee("stay", config.fees, stayPrice.total) });
    const id = await ctx.db.insert("resortBookings", {
      tenantId: resort.tenantId, resortId: resort._id, roomId: room._id, touristId: me._id,
      checkIn: args.checkIn, checkOut: args.checkOut, guests, contact, stayPrice, promoId: promotion.appliedPromoId,
      status: "requested", pickupBookingId: null,
      // Nothing to pay online (no deposit and no Kadao fee): no quote, so the stay does not wait for a payment of zero.
      ...(deposit.dueNow > 0 ? { stayQuote: deposit } : {}),
    });
    await ctx.scheduler.runAt(stayAnswerBy(Date.now(), args.checkIn), internal.resorts.closeUnanswered, { resortBookingId: id });
    await notifyBooking(ctx, resort.tenantId, owner._id, "New booking request", `${room.name}, ${dayRange(args.checkIn, args.checkOut)}. Confirm or decline in the resort console.`);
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
    requireInTown(resort, me, "unknown_resort");
    const owner = await answeringAccount(ctx, { kind: "resort", doc: resort });
    if (!owner) throw new ConvexError({ code: "resort_not_on_kadao" });
    const message = args.message.trim();
    if (message.length === 0 || message.length > 500) throw new ConvexError({ code: "invalid_message" });
    await assertFewOpenRequests(ctx, me._id, resort._id);
    const today = localDate(Date.now());
    const id = await ctx.db.insert("resortBookings", {
      tenantId: resort.tenantId, resortId: resort._id, roomId: null, touristId: me._id,
      checkIn: today, checkOut: today, status: "inquiry", pickupBookingId: null, message,
    });
    await notifyBooking(ctx, resort.tenantId, owner._id, "New inquiry", message.slice(0, 120));
    return id;
  },
});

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
    // From the check-in day the guest may already be there: they pay the place directly, and only the place knows if they came.
    if (b.checkIn <= localDate(Date.now())) {
      const place = await ctx.db.get("resorts", b.resortId);
      if (place?.ownerId) await notifyBooking(ctx, b.tenantId, place.ownerId, "Deposit not paid online", `${dayRange(b.checkIn, b.checkOut)}: the guest did not pay the deposit in time. If they came, collect the full price yourself. If not, cancel the stay to free the dates.`);
      return null;
    }
    const { stays } = await configToday(ctx, b.tenantId);
    if (!(await payDeadlinePassed(ctx, b._id, stayPayBy(b, stays.payWithinHours), (at) => ctx.scheduler.runAt(at, internal.resorts.expireUnpaidStay, { resortBookingId })))) return null;
    await ctx.db.patch("resortBookings", b._id, { status: "cancelled" });
    const resort = await ctx.db.get("resorts", b.resortId);
    if (b.touristId) await notifyBooking(ctx, b.tenantId, b.touristId, "Stay cancelled: deposit not paid", `${resort?.name ?? "The place"}, ${dayRange(b.checkIn, b.checkOut)}. The deposit was not paid in time, so the dates were freed. You can request them again.`);
    if (resort?.ownerId) await notifyBooking(ctx, b.tenantId, resort.ownerId, "Unpaid stay cancelled", `${dayRange(b.checkIn, b.checkOut)}: the guest did not pay the deposit in time. The dates are free again.`);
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

export const setLocation = mutation({
  args: { location: v.union(v.object({ lat: v.number(), lng: v.number() }), v.null()) },
  returns: v.null(),
  handler: async (ctx, { location }) => {
    const { resort } = await ownResort(ctx);
    if (location && !inServiceArea(location.lat, location.lng)) {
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
    await changePayoutAccount(ctx, me, await asBusiness(ctx, { kind: "resort", doc: resort }), args);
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
    if (b.touristId) await notifyBooking(ctx, b.tenantId, b.touristId, args.confirm ? `${resort.name} confirmed your stay` : `${resort.name} cannot take your booking`, `${dayRange(b.checkIn, b.checkOut)}.`);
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
    // A paid deposit has its own way back (a refund request), so it is checked apart.
    if (!customerMayCancel.stay({ ...stayFacts(stay), paid: false }, localDate(Date.now()))) throw new ConvexError({ code: "stay_cancellation_unavailable" });
    // A paid deposit is cancelled only through a refund request the admin approves (Q22, stayRefunds.ts).
    if (stay.chargeId !== undefined) throw new ConvexError({ code: "stay_deposit_paid" });
    if (await manualPaymentWaiting(ctx, stay._id)) throw new ConvexError({ code: "manual_payment_pending" });
    const resort = await ctx.db.get("resorts", stay.resortId);
    await ctx.db.patch("resortBookings", stay._id, { status: "cancelled" });
    if (resort?.ownerId) {
      await notifyBooking(ctx, stay.tenantId, resort.ownerId, "Guest cancelled a stay", `${dayRange(stay.checkIn, stay.checkOut)}.`);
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
    if (!partnerMayCancel.stay(stayFacts(stay), localDate(Date.now()))) throw new ConvexError({ code: "cannot_cancel", status: stay.status });
    // A driver may already be on the way to this guest.
    if (stay.pickupBookingId) throw new ConvexError({ code: "stay_has_pickup" });
    if (await manualPaymentWaiting(ctx, stay._id)) throw new ConvexError({ code: "customer_payment_pending" });
    const reason = cancelReason(args.reason);
    const refund = stay.chargeId ? await refundInFull(ctx, stay.chargeId) : null;
    // The guest had asked for the deposit back: this answers it.
    const asked = await openStayRefund(ctx, stay._id);
    if (asked && refund) await ctx.db.patch("stayRefundRequests", asked._id, { status: "approved", decidedBy: me._id, decidedAt: Date.now(), note: reason, amount: refund.toMethod + refund.toCredit });
    await ctx.db.patch("resortBookings", stay._id, { status: "cancelled", closed: { by: "partner", reason } });
    // The guest never paid the deposit and the check-in day is over: the place let nobody down.
    if (stay.checkIn < localDate(Date.now())) {
      await notifyBooking(ctx, stay.tenantId, stay.touristId, "Stay closed: deposit not paid", `${resort.name} closed your stay ${dayRange(stay.checkIn, stay.checkOut)}: ${reason} You paid nothing to Kadao.`);
      await audit(ctx, { tenantId: stay.tenantId, actorId: me._id, action: "stay.closed_unpaid", entity: "resortBookings", entityId: stay._id, detail: reason });
      return null;
    }
    await partnerLetDown(ctx, { tenantId: stay.tenantId, partner: { kind: "resort", id: resort._id }, name: resort.name, type: "cancelled", table: "resortBookings", booking: stay._id, log: { actorId: me._id, detail: reason }, notices: [
      { to: stay.touristId, title: "The place cancelled your stay", body: `${resort.name} cancelled ${dayRange(stay.checkIn, stay.checkOut)}: ${reason}${refund ? ` ${refundSentence(refund)}` : ""}` },
    ] });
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
    const dates = dayRange(stay.checkIn, stay.checkOut);
    const guest = { to: stay.touristId, title: "The place did not answer", body: `${resort?.name ?? "The place"} did not answer your request for ${dates}, so it was closed. You paid nothing. Try another place.` };
    if (!resort) { if (guest.to) await notifyBooking(ctx, stay.tenantId, guest.to, guest.title, guest.body); }
    else await partnerLetDown(ctx, { tenantId: stay.tenantId, partner: { kind: "resort", id: resort._id }, name: resort.name, type: "no_answer", table: "resortBookings", booking: stay._id, log: { actorId: null }, notices: [
      guest, { to: resort.ownerId, title: "Booking request closed", body: `You did not answer the request for ${dates} in time.` },
    ] });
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
    await finishStay(ctx, stay, { byScan: false });
    return null;
  },
});

/**
 * Completes a stay from its check-out day: the held deposit goes to the place. Kadao guests' stays (from the check-in
 * QR's start, checkIns.ts) are completed only by the place scanning the guest's QR at check-out, after the scan at
 * check-in; walk-in guests the place added have no QR and keep the button.
 */
export async function finishStay(ctx: MutationCtx, stay: Doc<"resortBookings">, { byScan, byAdmin = false }: { byScan: boolean; byAdmin?: boolean }) {
  const now = Date.now();
  if (stay.status !== "confirmed" || stay.checkOut > localDate(now)) {
    throw new ConvexError({ code: "stay_completion_unavailable" });
  }
  // The admin decides an open refund request first (the deposit must still be there to give back).
  if (await openStayRefund(ctx, stay._id)) throw new ConvexError({ code: "stay_refund_pending" });
  // An admin completes a stay the place forgot to scan, after checking with the guest (checkIns.completeUnscannedStay).
  if (closedByScan(stay) && !byAdmin) {
    if (stay.checkedInAt === undefined) throw new ConvexError({ code: "check_in_scan_required" });
    // The check-out scan closes it; a guest who left without it (dawn departure, dead phone) must not lock the place's
    // money, so from the day after check-out the place may close it (the arrival scan proved the stay).
    if (!byScan && stay.completedAt === undefined && !mayFinishWithoutScan(localDate(now), stay.checkOut)) throw new ConvexError({ code: "complete_by_scan" });
  }
  if (stay.completedAt === undefined) await ctx.db.patch("resortBookings", stay._id, { completedAt: now });
  // The stay happened: the held deposit goes to the place.
  if (stay.chargeId) await releaseToBusiness(ctx, stay.chargeId);
}

/** Releases a deposit still held after check-out when the place never marked the stay completed. */
export const settleStayDeposit = internalMutation({
  args: { resortBookingId: v.id("resortBookings") },
  returns: v.null(),
  handler: async (ctx, { resortBookingId }) => {
    const stay = await ctx.db.get("resortBookings", resortBookingId);
    if (!stay?.chargeId || stay.status !== "confirmed") return null;
    // A missed arrival requires admin review even after the settlement deadline.
    if (stay.touristId && needsCheckInScan(stay.checkIn) && stay.checkedInAt === undefined) return null;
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
    if (b.touristId) await notifyBooking(ctx, b.tenantId, b.touristId, `${resort.name} replied`, reply.slice(0, 160));
    return null;
  },
});

/**
 * D-08: book a pick-up for a confirmed guest: a private one-way ride from the terminal to the resort
 * at Kadao's rates, offered to drivers at once. The resort pays the full price: it is added to what the
 * resort owes Kadao once the trip is done (lib/resortPickup.ts).
 */
async function priceGuestPickup(ctx: QueryCtx, stayId: Id<"resortBookings">, today: string) {
  const { resort } = await ownResort(ctx);
  await requirePermission(ctx, "resort:request_pickup");
  await requireOpenService(ctx, resort.tenantId, "rides");
  const stay = await ctx.db.get("resortBookings", stayId);
  if (!stay || stay.resortId !== resort._id) throw new ConvexError({ code: "request_not_found" });
  if (stay.status !== "confirmed") throw new ConvexError({ code: "pickup_needs_confirmed_booking" });
  const touristId = stay.touristId;
  if (!touristId) throw new ConvexError({ code: "pickup_requires_guest_account" });
  if (stay.pickupBookingId) throw new ConvexError({ code: "pickup_already_requested" });
  // The pick-up is dispatched at once, so it is only for a guest arriving today.
  if (stay.checkIn !== today) throw new ConvexError({ code: "pickup_only_on_check_in_day", checkIn: stay.checkIn });
  if (!resort.location && !resort.fareDestinationSlug) throw new ConvexError({ code: "resort_has_no_fare_zone" });

  // Resort pickups use Kadao's one-way rate from the town center.
  const { card } = await rateCardFor(ctx, resort.tenantId);
  const vehicle = firstBookableVehicle(card);
  if (!vehicle) throw new ConvexError({ code: "vehicle_coming_soon" });
  const to = resort.location ? `resort:${resort._id}` : resort.fareDestinationSlug!;
  const priced = await priceCharter(ctx, resort.tenantId, { vehicle, tripType: "one_way", from: terminalPlace, to });
  return { resort, stay, touristId, to, vehicle, priced };
}

const guestPickupPrice = v.object({ total: v.number(), rateVersion: v.number(), settingsVersion: v.number() });

export const guestPickupQuote = query({
  args: { resortBookingId: v.id("resortBookings"), today: v.string() },
  returns: guestPickupPrice,
  handler: async (ctx, { resortBookingId, today }) => {
    const { priced } = await priceGuestPickup(ctx, resortBookingId, today);
    return { total: priced.quote.total, rateVersion: priced.rateVersion, settingsVersion: priced.settingsVersion };
  },
});

export const requestPickup = mutation({
  args: { resortBookingId: v.id("resortBookings"), expected: v.optional(guestPickupPrice) },
  handler: async (ctx, { resortBookingId, expected }) => {
    const { resort, stay, touristId, to, vehicle, priced } = await priceGuestPickup(ctx, resortBookingId, localDate(Date.now()));
    if (expected && (expected.total !== priced.quote.total || expected.rateVersion !== priced.rateVersion || expected.settingsVersion !== priced.settingsVersion)) {
      throw new ConvexError({ code: "ride_quote_changed" });
    }
    const terminal = await dispatchAreaFor(ctx, resort.tenantId);
    const fields = charterBookingFields(priced, { vehicle, tripType: "one_way" });

    const bookingId = await ctx.db.insert("bookings", {
      tenantId: resort.tenantId,
      touristId,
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
      qrSecret: newTripSecret(),
      requestedByResortId: resort._id,
      dropoffName: resort.name,
    });
    await ctx.db.insert("payments", {
      tenantId: resort.tenantId, bookingId, profileId: touristId, method: "resort", amount: fields.quote.total, creditApplied: 0,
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
    return await storePhotos(ctx, photos, { limit: 4, code: "invalid_stay_photos" }, (ids) => ctx.runMutation(internal.resorts.commitGallery, { resortId, photos: ids }));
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
    return await storePhotos(ctx, photos, { limit: 4, code: "invalid_stay_photos" }, (ids) => ctx.runMutation(internal.resorts.commitRoomPhotos, { roomId, photos: ids }));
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
    return await storePhotos(ctx, photos, { limit: 4, code: "invalid_stay_photos" }, (ids) => ctx.runMutation(internal.resorts.appendGalleryPhotos, { resortId, photos: ids }));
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
    const resort = await ctx.db.get("resorts", stay.resortId);
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "Stay review to check", `A guest rated ${resort?.name ?? "a stay"} ${rating} of 5. Check it in Resorts before it is shown.`);
    return null;
  },
});

export const submitStayReview = action({
  args: { ...reviewFields, photos: photoInput },
  returns: v.null(),
  handler: async (ctx, { photos, ...review }): Promise<null> => {
    await ctx.runQuery(internal.resorts.reviewAccess, { stayId: review.stayId });
    return await storePhotos(ctx, photos, { limit: 3, code: "invalid_stay_photos" }, (ids) => ctx.runMutation(internal.resorts.commitStayReview, { ...review, photos: ids }));
  },
});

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
    requireNotAboutMe(me, row.authorId, (await ctx.db.get("resorts", row.resortId))?.ownerId);
    const status = approve ? "approved" : "rejected";
    await ctx.db.patch("stayReviews", id, { status, moderationReason: approve ? undefined : reason });
    if (approve) {
      const resort = await ctx.db.get("resorts", row.resortId);
      requireInTown(resort, me, "unknown_resort");
      await ctx.db.patch("resorts", resort._id, {
        rating: (resort.rating * resort.ratingCount + row.rating) / (resort.ratingCount + 1),
        ratingCount: resort.ratingCount + 1,
      });
    }
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: `stay_review.${status}`, entity: "stayReviews", entityId: id, detail: approve ? "Published unchanged" : reason! });
    return null;
  },
});
