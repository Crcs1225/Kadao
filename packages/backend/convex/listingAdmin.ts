import { cleanContact, formatOpeningHours } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { addNotification } from "./lib/notifications";
import { localDate } from "./lib/time";
import { deletePapersOf, refreshTrusted } from "./lib/trust";
import { attachOwnedUpload } from "./media";

/**
 * Staff manage stays and restaurants by hand (decided 2026-12-15): the super admin adds, edits and deletes
 * free listings and takes an owner off a listing; admins who verify partners link an owner's account.
 * A listing with no owner is a free listing: tourists see its own contacts, and Kadao takes no bookings for it.
 */

const kind = v.union(v.literal("resort"), v.literal("restaurant"));
type Kind = "resort" | "restaurant";
type Listing = { kind: "resort"; doc: Doc<"resorts"> } | { kind: "restaurant"; doc: Doc<"restaurants"> };
type Me = Doc<"profiles">;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAY_TYPES = ["resort", "hotel", "transient"] as const;
const NAME = { resort: "stay", restaurant: "restaurant" } as const;

async function loadListing(ctx: QueryCtx, me: Me, k: Kind, id: string): Promise<Listing> {
  if (k === "resort") {
    const rid = ctx.db.normalizeId("resorts", id);
    const doc = rid ? await ctx.db.get("resorts", rid) : null;
    if (doc && doc.tenantId === me.tenantId) return { kind: "resort", doc };
  } else {
    const rid = ctx.db.normalizeId("restaurants", id);
    const doc = rid ? await ctx.db.get("restaurants", rid) : null;
    if (doc && doc.tenantId === me.tenantId) return { kind: "restaurant", doc };
  }
  throw new ConvexError({ code: "listing_not_found" });
}

function invalid(field: string, reason: string): never {
  throw new ConvexError({ code: "invalid_value", field, reason });
}

const oneLine = (raw: string | undefined, label: string, max: number, required = false) => {
  const s = (raw ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  if (required && !s) invalid(label, "required");
  if (s.length > max) invalid(label, `at most ${max} characters`);
  return s;
};

const contact = (channel: "facebook" | "instagram" | "website" | "phone", label: string, raw: string | undefined) => {
  if (!raw?.trim()) return undefined;
  const clean = cleanContact(channel, raw);
  if (!clean) invalid(label, channel === "phone" ? "a Philippine number such as 0917 123 4567" : channel === "website" ? "an https web address" : `a ${channel === "facebook" ? "facebook.com or m.me" : "instagram.com"} page link`);
  return clean;
};

const details = v.object({
  name: v.string(),
  description: v.string(),
  stayType: v.optional(v.union(v.literal("resort"), v.literal("hotel"), v.literal("transient"))),
  cuisine: v.optional(v.string()),
  address: v.optional(v.string()),
  openingHours: v.optional(v.string()),
  /** A stay's map pin; null clears it. */
  location: v.optional(v.union(v.object({ lat: v.number(), lng: v.number() }), v.null())),
  phone: v.optional(v.string()),
  facebookUrl: v.optional(v.string()),
  instagramUrl: v.optional(v.string()),
  websiteUrl: v.optional(v.string()),
  businessEmail: v.optional(v.string()),
});
type Details = typeof details.type;

/** The fields both kinds share, checked. An empty contact clears it. */
function cleanDetails(k: Kind, d: Details) {
  const email = d.businessEmail?.trim();
  if (email && (email.length > 254 || !EMAIL.test(email))) invalid("Email for inquiries", "an email address such as hello@example.com");
  const common = {
    name: oneLine(d.name, "Name", 80, true),
    description: (d.description ?? "").replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" ? c : " ")).trim().slice(0, 600),
    facebookUrl: contact("facebook", "Facebook page", d.facebookUrl),
    instagramUrl: contact("instagram", "Instagram", d.instagramUrl),
    websiteUrl: contact("website", "Website", d.websiteUrl),
    businessEmail: email || undefined,
  };
  if ((d.description ?? "").trim().length > 600) invalid("Description", "at most 600 characters");
  if (k === "resort") {
    const location = d.location ?? undefined;
    if (location && (!Number.isFinite(location.lat) || !Number.isFinite(location.lng) || Math.abs(location.lat) > 90 || Math.abs(location.lng) > 180)) {
      invalid("Map pin", "latitude −90 to 90 and longitude −180 to 180");
    }
    if (d.stayType && !STAY_TYPES.includes(d.stayType)) invalid("Type", "resort, hotel or transient");
    return { ...common, kind: "resort" as const, stayType: d.stayType ?? "resort", location, contactPhone: contact("phone", "Phone", d.phone) };
  }
  return {
    ...common, kind: "restaurant" as const,
    cuisine: oneLine(d.cuisine, "Cuisine", 60) || "Filipino",
    address: oneLine(d.address, "Address", 160, true),
    openingHours: oneLine(d.openingHours, "Opening hours", 120),
    phone: contact("phone", "Phone", d.phone) ?? null,
  };
}

export const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

/** Two listings of a kind with one name confuse tourists and the leads report. */
async function assertNameFree(ctx: QueryCtx, tenantId: Id<"tenants">, k: Kind, name: string, selfId: string | null) {
  if (k === "resort") {
    for await (const r of ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId))) {
      if (r._id !== selfId && sameName(r.name, name)) throw new ConvexError({ code: "listing_name_taken" });
    }
  } else {
    for await (const r of ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId))) {
      if (r._id !== selfId && sameName(r.name, name)) throw new ConvexError({ code: "listing_name_taken" });
    }
  }
}

/**
 * An open invite (G-05) hands this listing to its invitee when they accept. Linking someone else or deleting the
 * listing first would make their sign-up fail: revoke the invite on the Users page first.
 */
export async function assertNoOpenInvite(ctx: QueryCtx, l: Listing) {
  for (const status of ["sending", "pending", "delivery_unknown"] as const) {
    const open = await ctx.db.query("accountInvites").withIndex("by_tenantId_and_claimId_and_status", (q) =>
      q.eq("tenantId", l.doc.tenantId).eq("claim.id", l.doc._id).eq("status", status)).first();
    if (open && open.expiresAt > Date.now()) throw new ConvexError({ code: "listing_invite_pending" });
  }
}

/** Add a free listing (no `id`) or change a listing's details. Super admin. */
export const save = mutation({
  args: { kind, id: v.optional(v.string()), details },
  returns: v.string(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const clean = cleanDetails(args.kind, args.details);
    const existing = args.id === undefined ? null : await loadListing(ctx, me, args.kind, args.id);
    await assertNameFree(ctx, me.tenantId, args.kind, clean.name, existing?.doc._id ?? null);
    let id: string;
    if (clean.kind === "resort") {
      const { kind: _k, ...fields } = clean;
      void _k;
      if (existing) await ctx.db.patch("resorts", existing.doc._id as Id<"resorts">, fields);
      id = existing?.doc._id ?? await ctx.db.insert("resorts", { tenantId: me.tenantId, ownerId: null, rating: 0, ratingCount: 0, permit: null, ...fields });
    } else {
      const { kind: _k, ...fields } = clean;
      void _k;
      // Once the owner set weekly hours, the shown text always follows them (restaurants.updateHours).
      const hours = existing?.kind === "restaurant" ? existing.doc.hours : undefined;
      if (existing) await ctx.db.patch("restaurants", existing.doc._id as Id<"restaurants">, hours ? { ...fields, openingHours: formatOpeningHours(hours) } : fields);
      // Staff checked the place: listed straight away. No owner, so no orders (they need a Verified owner).
      id = existing?.doc._id ?? await ctx.db.insert("restaurants", { tenantId: me.tenantId, ownerId: null, status: "approved", acceptsPreorders: false, ...fields });
    }
    await audit(ctx, {
      tenantId: me.tenantId, actorId: me._id, action: existing ? "listing.update" : "listing.create",
      entity: args.kind === "resort" ? "resorts" : "restaurants", entityId: id, detail: clean.name,
    });
    return id;
  },
});

const MAX_STAY_PHOTOS = 20;

/** A listing's uploaded photos, the cover first. A restaurant has one. Super admin. */
export const photos = query({
  args: { kind, id: v.string() },
  returns: v.array(v.object({ id: v.id("_storage"), url: v.string() })),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const l = await loadListing(ctx, me, args.kind, args.id);
    const ids = l.kind === "resort" ? l.doc.gallery ?? [] : l.doc.photoId ? [l.doc.photoId] : [];
    const rows = await Promise.all(ids.map(async (id) => ({ id, url: await ctx.storage.getUrl(id) })));
    return rows.filter((p): p is { id: Id<"_storage">; url: string } => p.url !== null);
  },
});

/** Add an uploaded photo: to the end of a stay's gallery, or in place of a restaurant's photo. Super admin. */
export const addPhoto = mutation({
  args: { kind, id: v.string(), photoId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const l = await loadListing(ctx, me, args.kind, args.id);
    await attachOwnedUpload(ctx, args.photoId, me._id, "listing_photo");
    if (l.kind === "resort") {
      const gallery = l.doc.gallery ?? [];
      if (gallery.length >= MAX_STAY_PHOTOS) throw new ConvexError({ code: "stay_gallery_limit" });
      await ctx.db.patch("resorts", l.doc._id, { gallery: [...gallery, args.photoId] });
    } else {
      await ctx.db.patch("restaurants", l.doc._id, { photoId: args.photoId });
      if (l.doc.photoId) await ctx.storage.delete(l.doc.photoId);
    }
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "listing.photo_add", entity: l.kind === "resort" ? "resorts" : "restaurants", entityId: l.doc._id, detail: l.doc.name });
    return null;
  },
});

/** Remove one of the listing's photos, or make it the cover of a stay. Super admin. */
export const changePhoto = mutation({
  args: { kind, id: v.string(), photoId: v.id("_storage"), change: v.union(v.literal("remove"), v.literal("cover")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const l = await loadListing(ctx, me, args.kind, args.id);
    const current = l.kind === "resort" ? l.doc.gallery ?? [] : l.doc.photoId ? [l.doc.photoId] : [];
    // Another tab may have removed it already; never touch a file that is not this listing's.
    if (!current.includes(args.photoId)) return null;
    const rest = current.filter((id) => id !== args.photoId);
    if (l.kind === "resort") {
      await ctx.db.patch("resorts", l.doc._id, args.change === "cover"
        ? { gallery: [args.photoId, ...rest] }
        : { gallery: rest, ...(l.doc.profilePhotoId === args.photoId ? { profilePhotoId: undefined } : {}) });
    } else if (args.change === "remove") await ctx.db.patch("restaurants", l.doc._id, { photoId: undefined });
    if (args.change === "remove") await ctx.storage.delete(args.photoId);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: `listing.photo_${args.change}`, entity: l.kind === "resort" ? "resorts" : "restaurants", entityId: l.doc._id, detail: l.doc.name });
    return null;
  },
});

/** Why a listing cannot change hands now, or null. Money and open bookings stay with the owner who took them. */
async function ownerChangeBlocker(ctx: QueryCtx, l: Listing): Promise<string | null> {
  const today = localDate(Date.now());
  if (l.kind === "resort") {
    const id = l.doc._id;
    if (await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", id).eq("status", "requested")).first()) return "stay requests waiting for an answer";
    const stay = await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", id).eq("status", "confirmed"))
      .filter((q) => q.and(q.eq(q.field("completedAt"), undefined), q.gte(q.field("checkOut"), today))).first();
    if (stay) return "confirmed stays not finished yet";
    // A guest pick-up is billed to the resort once it is done (lib/resortPickup.ts): it must not reach the next owner.
    for (const status of ["pending_payment", "offering", "accepted", "in_progress"] as const) {
      const ride = await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", l.doc.tenantId).eq("status", status))
        .filter((q) => q.eq(q.field("requestedByResortId"), id)).first();
      if (ride) return "guest pick-ups not finished yet";
    }
    const refund = await ctx.db.query("stayRefundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", l.doc.tenantId).eq("status", "requested"))
      .filter((q) => q.eq(q.field("resortId"), id)).first();
    if (refund) return "stay refund requests waiting for a decision";
  } else {
    const id = l.doc._id;
    for (const status of ["pending_payment", "requested", "confirmed", "preparing", "cooking", "ready", "out_for_delivery"] as const) {
      if (await ctx.db.query("restaurantOrders").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", id).eq("status", status)).first()) return "orders still under way";
    }
    if (await ctx.db.query("restaurantEvents").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", id).eq("status", "requested")).first()) return "event inquiries waiting for an answer";
    const event = await ctx.db.query("restaurantEvents").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", id).eq("status", "accepted"))
      .filter((q) => q.gte(q.field("date"), today)).first();
    if (event) return "accepted events still to come";
    // A claim refund is taken from the business's payouts (businessDeductions).
    const claim = await ctx.db.query("restaurantClaims").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id))
      .filter((q) => q.or(q.eq(q.field("status"), "open"), q.eq(q.field("status"), "in_person"), q.eq(q.field("status"), "escalated"))).first();
    if (claim) return "refund claims not decided yet";
  }
  const businessId = l.doc._id;
  if (await ctx.db.query("gatewayCharges").withIndex("by_businessId_and_status_and_payoutId", (q) => q.eq("business.id", businessId).eq("status", "held")).first()) return "payments still held";
  if (await ctx.db.query("gatewayCharges").withIndex("by_businessId_and_status_and_payoutId", (q) => q.eq("business.id", businessId).eq("status", "released").eq("payoutId", undefined)).first()) return "a payout not sent yet";
  if (await ctx.db.query("businessDeductions").withIndex("by_businessId_and_status", (q) => q.eq("business.id", businessId).eq("status", "pending")).first()) return "refunds the owner still owes Kadao";
  return null;
}

/**
 * Take the owner off: their payout account, payouts pause and Trusted papers go with them, and they lose the
 * owner role if this was their only listing of the kind. The listing itself (rooms, menu, photos) stays.
 */
async function detachOwner(ctx: MutationCtx, me: Me, l: Listing) {
  const ownerId = l.doc.ownerId;
  if (!ownerId) return;
  const blocker = await ownerChangeBlocker(ctx, l);
  if (blocker) throw new ConvexError({ code: "listing_owner_busy", reason: blocker });
  const cleared = { ownerId: null, payoutAccount: undefined, payoutAccountChangedAt: undefined, payoutsPaused: undefined };
  if (l.kind === "resort") await ctx.db.patch("resorts", l.doc._id, cleared);
  // Without a Verified owner the restaurant takes no orders; switching pre-orders off says so on its page.
  else await ctx.db.patch("restaurants", l.doc._id, { ...cleared, acceptsPreorders: false });
  await deletePapersOf(ctx, l.doc._id);
  await refreshTrusted(ctx, l.kind, l.doc._id);
  const owner = await ctx.db.get("profiles", ownerId);
  if (owner && owner.tenantId === me.tenantId) {
    const stillOwns = l.kind === "resort"
      ? await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", owner._id)).first()
      : await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", owner._id)).first();
    if (!stillOwns && owner.roles.includes(l.kind)) {
      const roles = owner.roles.filter((role) => role !== l.kind);
      if (!roles.length) roles.push("tourist");
      const activeRole = owner.activeRole === l.kind ? (roles.includes("tourist") ? "tourist" : roles[0]!) : owner.activeRole;
      await ctx.db.patch("profiles", owner._id, { roles, activeRole });
    }
    await addNotification(ctx, {
      tenantId: me.tenantId, profileId: owner._id, title: `You no longer manage ${l.doc.name}`,
      body: `Kadao took your account off ${l.doc.name}. Contact Kadao if this is a mistake.`,
    });
  }
}

/** Free listing again: the owner is taken off. Super admin. */
export const removeOwner = mutation({
  args: { kind, id: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const l = await loadListing(ctx, me, args.kind, args.id);
    if (!l.doc.ownerId) return null;
    const before = l.doc.ownerId;
    await detachOwner(ctx, me, l);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "listing.remove_owner", entity: args.kind === "resort" ? "resorts" : "restaurants", entityId: l.doc._id, detail: `was ${before}` });
    return null;
  },
});

/**
 * Link the owner's existing account (email or username) to a listing; it gets the owner role. A listing that
 * already has an owner changes hands only when nothing is under way. Someone without an account is invited instead.
 */
export const assignOwner = mutation({
  args: { kind, id: v.string(), account: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const l = await loadListing(ctx, me, args.kind, args.id);
    const handle = args.account.trim().toLowerCase();
    const owner = handle ? await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", handle)).unique() : null;
    if (!owner || owner.tenantId !== me.tenantId || owner.suspended || owner.deletedAt) throw new ConvexError({ code: "owner_account_not_found" });
    if (owner._id === l.doc.ownerId) return null;
    await assertNoOpenInvite(ctx, l);
    // The consoles show one resort and one restaurant per owner: a second would be left unmanaged.
    const other = args.kind === "resort"
      ? await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", owner._id)).first()
      : await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", owner._id)).first();
    if (other) throw new ConvexError({ code: args.kind === "resort" ? "owner_has_resort" : "owner_has_restaurant", resort: other.name });
    const previous = l.doc.ownerId;
    await detachOwner(ctx, me, l);
    if (!owner.roles.includes(args.kind)) await ctx.db.patch("profiles", owner._id, { roles: [...owner.roles, args.kind] });
    if (l.kind === "resort") await ctx.db.patch("resorts", l.doc._id, { ownerId: owner._id });
    else await ctx.db.patch("restaurants", l.doc._id, { ownerId: owner._id });
    await refreshTrusted(ctx, l.kind, l.doc._id);
    await audit(ctx, {
      tenantId: me.tenantId, actorId: me._id, action: l.kind === "resort" ? "resort.assign_owner" : "restaurant.assign_owner",
      entity: l.kind === "resort" ? "resorts" : "restaurants", entityId: l.doc._id, detail: `${owner.username}${previous ? ` (replaced ${previous})` : ""}`,
    });
    await addNotification(ctx, {
      tenantId: me.tenantId, profileId: owner._id, title: `Your ${NAME[l.kind]} listing is ready`,
      body: l.kind === "resort"
        ? `You now manage ${l.doc.name} on Kadao. Switch to your resort account to set rooms, rates and photos.`
        : `You now manage ${l.doc.name} on Kadao. Switch to your restaurant account to set your menu, hours and photos.`,
    });
    return null;
  },
});

/** What still points at a free listing; a listing that is in use is not deleted (hide a restaurant instead). */
async function usedBy(ctx: QueryCtx, l: Listing): Promise<string | null> {
  if (l.doc.ownerId) return "an owner account";
  if (l.kind === "resort") {
    const id = l.doc._id;
    if (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", id)).first()) return "rooms";
    if (await ctx.db.query("resortBookings").withIndex("by_resortId_and_checkIn", (q) => q.eq("resortId", id)).first()) return "stay bookings";
  } else {
    const id = l.doc._id;
    if (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "menu items";
    if (await ctx.db.query("restaurantOrders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "orders";
    if (await ctx.db.query("restaurantEvents").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "event inquiries";
    if (await ctx.db.query("restaurantRiders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "riders";
    if (await ctx.db.query("restaurantClaims").withIndex("by_restaurantId", (q) => q.eq("restaurantId", id)).first()) return "refund claims";
  }
  // A listing that had an owner before keeps its money history and records.
  if (await ctx.db.query("gatewayCharges").withIndex("by_businessId", (q) => q.eq("business.id", l.doc._id)).first()) return "payments";
  if (await ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", l.doc._id)).first()) return "payouts";
  if (await ctx.db.query("businessDeductions").withIndex("by_businessId_and_status", (q) => q.eq("business.id", l.doc._id)).first()) return "charges to the business";
  if (await ctx.db.query("partnerStrikes").withIndex("by_partnerId_and_occurredAt", (q) => q.eq("partner.id", l.doc._id)).first()) return "strikes";
  if (l.kind === "resort") {
    const id = l.doc._id;
    const pickup = await ctx.db.query("bookings").withIndex("by_tenantId", (q) => q.eq("tenantId", l.doc.tenantId))
      .filter((q) => q.eq(q.field("requestedByResortId"), id)).first();
    if (pickup) return "pick-up bookings";
  }
  return null;
}

/** Delete a free listing nothing uses. Its visits and inquiries stay in the reports as "Removed listing". Super admin. */
export const remove = mutation({
  args: { kind, id: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const l = await loadListing(ctx, me, args.kind, args.id);
    await assertNoOpenInvite(ctx, l);
    const user = await usedBy(ctx, l);
    if (user) throw new ConvexError({ code: "record_in_use", usedBy: user });
    await deletePapersOf(ctx, l.doc._id);
    if (l.kind === "resort") {
      for (const file of [...(l.doc.gallery ?? []), l.doc.profilePhotoId, l.doc.permitFileId, l.doc.permitUpload?.fileId]) if (file) await ctx.storage.delete(file);
      await ctx.db.delete("resorts", l.doc._id);
    } else {
      for (const file of [l.doc.photoId, l.doc.permitFileId, l.doc.permitUpload?.fileId]) if (file) await ctx.storage.delete(file);
      await ctx.db.delete("restaurants", l.doc._id);
    }
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "listing.delete", entity: args.kind === "resort" ? "resorts" : "restaurants", entityId: l.doc._id, detail: l.doc.name });
    return null;
  },
});
