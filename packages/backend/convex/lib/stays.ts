import { addDays, answerBy, customerMayCancel, dayRange } from "@kadao/core";
import { type FilterBuilder, type NamedTableInfo } from "convex/server";
import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { type ActionCtx, type MutationCtx, type QueryCtx } from "../_generated/server";
import { requirePermission } from "./auth";
import { chargeWithSplit, type GatewayMethod, type ManualCharge } from "./gateway";
import { configToday } from "./tenant";
import { isStayDate, MAX_STAY_NIGHTS, stayQuote } from "./stayInventory";
import { DAY_MS, localDate } from "./time";
import { latestStayRefund } from "../stayRefunds";




import { notifyBooking } from "./notifications";


/** The rules and views of stays that resorts.ts (the public functions) and other modules share. */

export function nights(checkIn: string, checkOut: string) {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

/** A request the place declined, or that was cancelled, does not use up a promotion. */
export const wentAhead = (q: FilterBuilder<NamedTableInfo<DataModel, "resortBookings">>) =>
  q.and(q.neq(q.field("status"), "declined"), q.neq(q.field("status"), "cancelled"));

export async function bookingPromotions(ctx: QueryCtx, resort: Doc<"resorts">, profile: Doc<"profiles"> | null) {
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

export async function promotionQuote(ctx: QueryCtx, resort: Doc<"resorts">, room: Doc<"rooms">, profile: Doc<"profiles"> | null,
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
export 
/** A tourist may have at most this many unanswered requests and inquiries open at one resort (owner inbox flood). */
const MAX_OPEN_PER_RESORT = 3;

export async function assertFewOpenRequests(ctx: QueryCtx, touristId: Id<"profiles">, resortId: Id<"resorts">) {
  const [requests, inquiries] = await Promise.all([
    ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_status_and_checkIn",
      (q) => q.eq("touristId", touristId).eq("resortId", resortId).eq("status", "requested").gte("checkIn", localDate(Date.now()))).take(MAX_OPEN_PER_RESORT),
    ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_status_and_reply",
      (q) => q.eq("touristId", touristId).eq("resortId", resortId).eq("status", "inquiry").eq("reply", undefined)).take(MAX_OPEN_PER_RESORT),
  ]);
  if (requests.length + inquiries.length >= MAX_OPEN_PER_RESORT) throw new ConvexError({ code: "too_many_open_requests" });
}

/** Public resort page: tier, rooms and whether it can be booked online. */
export async function availableResortOwner(ctx: QueryCtx, resort: Doc<"resorts">) {
  const owner = resort.ownerId ? await ctx.db.get("profiles", resort.ownerId) : null;
  return owner && owner.tenantId === resort.tenantId && !owner.suspended && owner.roles.includes("resort") ? owner : null;
}

export function bookingContact(phoneInput?: string, facebookInput?: string) {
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

/** A place can still confirm on the check-in day itself, so that day's end is the latest. */
export const stayAnswerBy = (askedAt: number, checkIn: string) => answerBy(askedAt, Date.parse(`${addDays(checkIn, 1)}T00:00:00+08:00`));

/** What the cancellation rules (core cancellation.ts) need to know about a stay. */
export const stayFacts = (b: Doc<"resortBookings">) => ({ status: b.status, checkIn: b.checkIn, completed: b.completedAt !== undefined, paid: b.chargeId !== undefined, pickupBooked: Boolean(b.pickupBookingId) });

export async function presentStay(ctx: QueryCtx, b: Doc<"resortBookings">) {
  const resort = await ctx.db.get("resorts", b.resortId);
  const room = b.roomId ? await ctx.db.get("rooms", b.roomId) : null;
  return {
    _id: b._id, status: b.status, checkIn: b.checkIn, checkOut: b.checkOut, message: b.message ?? null, reply: b.reply ?? null,
    resortName: resort?.name ?? "", roomName: room?.name ?? null, nightlyRate: room?.nightlyRate ?? null,
    canCancel: customerMayCancel.stay(stayFacts(b), localDate(Date.now())),
    closed: b.closed ?? null, answerBy: b.status === "requested" && !b.manualGuest ? stayAnswerBy(b._creationTime, b.checkIn) : null,
    guests: b.guests ?? null, completedAt: b.completedAt ?? null, checkedInAt: b.checkedInAt ?? null, stayPrice: b.stayPrice ?? null,
    nights: b.roomId ? nights(b.checkIn, b.checkOut) : null, pickupBookingId: b.pickupBookingId,
    resortKind: resort?.stayType ?? "resort",
    stayQuote: b.stayQuote ?? null,
    depositPaid: b.chargeId !== undefined,
    depositDue: b.status === "confirmed" && b.stayQuote !== undefined && b.chargeId === undefined && b.completedAt === undefined && b.checkIn >= localDate(Date.now()),
    /** Q22: the guest's latest refund request for a paid deposit, if any. */
    refund: b.chargeId ? await latestStayRefund(ctx, b._id) : null,
  };
}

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
    // after the settlement delay if the required arrival scan was recorded.
    await ctx.db.patch("resortBookings", b._id, { chargeId: result.chargeId });
    const { stays } = await configToday(ctx, b.tenantId);
    await ctx.scheduler.runAt(Date.parse(`${b.checkOut}T12:00:00+08:00`) + stays.settleDays * DAY_MS, internal.resorts.settleStayDeposit, { resortBookingId: b._id });
    if (resort.ownerId) await notifyBooking(ctx, resort.tenantId, resort.ownerId, "Deposit paid", `The guest paid the deposit for ${dayRange(b.checkIn, b.checkOut)}. The rest is paid at check-in.`);
    return { status: "paid" as const, reference: result.reference, charged: result.charged, creditApplied: result.creditApplied };
}

// ───────────────────────── resort owner (web console) ─────────────────────────
export 
async function presentGuestStay(ctx: QueryCtx, stay: Doc<"resortBookings">) {
  const review = await ctx.db.query("stayReviews").withIndex("by_stayId", (q) => q.eq("stayId", stay._id)).unique();
  return {
    ...(await presentStay(ctx, stay)), resortId: stay.resortId, reviewStatus: review?.status ?? null,
    canReview: !review && stayHasEnded(stay, localDate(Date.now())),
  };
}

export async function ownResort(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "resort:manage_listing");
  const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
  if (!resort) throw new ConvexError({ code: "no_resort_listing" });
  return { me, resort };
}

export async function presentOwnerStay(ctx: QueryCtx, stay: Doc<"resortBookings">) {
  const guest = stay.touristId ? await ctx.db.get("profiles", stay.touristId) : null;
  const pickup = stay.pickupBookingId ? await ctx.db.get("bookings", stay.pickupBookingId) : null;
  return { ...(await presentStay(ctx, stay)), guestFirstName: stay.manualGuest?.name ?? guest?.name.split(" ")[0] ?? "Guest", guestName: stay.manualGuest?.name ?? guest?.name ?? "Guest", guestPhone: stay.contact?.phone ?? (stay.manualGuest?.phone || guest?.phone || null), guestFacebook: stay.contact?.facebook ?? null, isManual: !!stay.manualGuest, pickupStatus: pickup?.status ?? null };
}

export async function findStayRoom(ctx: QueryCtx, { resortId, roomId }: { resortId: Id<"resorts">; roomId: Id<"rooms"> }) {
  const [resort, room] = await Promise.all([ctx.db.get("resorts", resortId), ctx.db.get("rooms", roomId)]);
  if (!resort || !room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
  return { resort, room };
}

export function matchesPhoto(bytes: Uint8Array, mime: string) {
  if (mime === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  if (mime === "image/webp") return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function withStayPhotos(ctx: ActionCtx, photos: { bytes: ArrayBuffer; mime: string }[], limit: number, commit: (ids: Id<"_storage">[]) => Promise<null>) {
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

export function stayHasEnded(stay: Pick<Doc<"resortBookings">, "status" | "checkOut" | "completedAt">, today: string) {
  return stay.status === "confirmed" && stay.completedAt !== undefined && stay.checkOut <= today;
}

export async function reviewableStay(ctx: QueryCtx, stayId: Id<"resortBookings">) {
  const me = await requirePermission(ctx, "booking:review");
  const stay = await ctx.db.get("resortBookings", stayId);
  if (!stay || stay.touristId !== me._id || stay.tenantId !== me.tenantId ||
      !stayHasEnded(stay, localDate(Date.now()))) throw new ConvexError({ code: "stay_review_unavailable" });
  const existing = await ctx.db.query("stayReviews").withIndex("by_stayId", (q) => q.eq("stayId", stayId)).unique();
  if (existing) throw new ConvexError({ code: "stay_already_reviewed" });
  return { me, stay };
}

export async function presentStayReview(ctx: QueryCtx, review: Doc<"stayReviews">) {
  const photos = await Promise.all(review.photos.map((id) => ctx.storage.getUrl(id)));
  return { id: review._id, rating: review.rating, comment: review.comment, createdAt: review._creationTime,
    photos: photos.filter((url): url is string => url !== null), reply: review.reply ?? null, repliedAt: review.repliedAt ?? null };
}
