import { attachOwnedUpload } from "./media";
import { DEFAULT_FULFILLMENT, formatOpeningHours, inServiceArea, MENU_CATEGORIES, openingHoursValid, menuItemOrderable, menuItemProblems, offeredFulfillment, restaurantListable, restaurantPaperValid, serviceSettingsProblems, isTrusted } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { localDate } from "./lib/time";
import { canBrowseService, operationsVersionInForce, settingsInForce, tenantBySlug } from "./lib/tenant";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { requireInTown, requireNotAboutMe } from "./lib/town";
import { takesBookings } from "./lib/openToCustomers";
import { strikeSummary } from "./lib/reliability";
import { listingContacts } from "./listingLeads";

/**
 * P2-12: restaurants and menus. Owners (role `restaurant`) manage their listing; the admin approves
 * it before tourists can see it. Pre-orders, refund claims and payouts come next (P2-13 to P2-15).
 */

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_ITEMS = 150;
/** Restaurants of one town the admin search looks through. */
const MAX_ADMIN_SEARCH = 2000;

const photoUrl = (ctx: QueryCtx, id: Id<"_storage"> | undefined, demo?: string) =>
  id ? ctx.storage.getUrl(id) : Promise.resolve(demo && /^\/restaurant-demo\/[a-z0-9-]+\.webp$/.test(demo) ? demo : null);

async function assertPhoto(ctx: QueryCtx, id: Id<"_storage">) {
  const meta = await ctx.db.system.get("_storage", id);
  if (!meta || !meta.contentType?.startsWith("image/") || meta.size > MAX_PHOTO_BYTES) throw new ConvexError({ code: "invalid_photo" });
}

function cleanText(value: string, field: string, min: number, max: number) {
  const t = value.trim();
  if (t.length < min || t.length > max) throw new ConvexError({ code: "invalid_restaurant", field });
  return t;
}

const profileFields = {
  name: v.string(),
  description: v.string(),
  cuisine: v.string(),
  address: v.string(),
  openingHours: v.string(),
  phone: v.union(v.string(), v.null()),
};
type ProfileFields = { name: string; description: string; cuisine: string; address: string; openingHours: string; phone: string | null };

function cleanProfile(p: ProfileFields) {
  return {
    name: cleanText(p.name, "name", 2, 80),
    description: cleanText(p.description, "description", 0, 600),
    cuisine: cleanText(p.cuisine, "cuisine", 2, 60),
    address: cleanText(p.address, "address", 4, 160),
    openingHours: cleanText(p.openingHours, "openingHours", 3, 120),
    phone: p.phone && p.phone.trim() ? cleanText(p.phone, "phone", 7, 20) : null,
  };
}

async function itemsOf(ctx: QueryCtx, restaurantId: Id<"restaurants">) {
  return await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", restaurantId)).take(MAX_ITEMS);
}

const categoryOrder = (c: string) => {
  const i = (MENU_CATEGORIES as readonly string[]).indexOf(c);
  return i === -1 ? MENU_CATEGORIES.length : i;
};

/** `open`: the restaurant takes bookings now. */
async function presentItems(ctx: QueryCtx, r: Doc<"restaurants">, items: Doc<"menuItems">[], open: boolean) {
  const sorted = [...items].sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || a.name.localeCompare(b.name));
  return await Promise.all(sorted.map(async (i) => ({
    _id: i._id, name: i.name, description: i.description, category: i.category, price: i.price, serves: i.serves,
    available: i.available, orderable: open && menuItemOrderable(r, i), photoUrl: await photoUrl(ctx, i.photoId, i.demoPhoto),
  })));
}

function priceRange(items: Doc<"menuItems">[]) {
  const prices = items.filter((i) => i.available).map((i) => i.price);
  return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null;
}

/** What the restaurant is set to offer: meal pre-orders (with how they are served) and event-space inquiries. */
export function restaurantServices(r: Doc<"restaurants">) {
  const fulfillment = r.fulfillment ?? DEFAULT_FULFILLMENT;
  // Only a badge (G-06): orders need no paper since 2026-12-17.
  const verified = restaurantPaperValid(r.permit, localDate(Date.now()));
  return {
    acceptsPreorders: r.acceptsPreorders,
    verified,
    trusted: isTrusted(verified, r.trustedUntil, localDate(Date.now())),
    hours: r.hours ?? null,
    fulfillment,
    // Nobody can answer an order for a place without an owner account (restaurantOrders.create refuses it).
    methods: r.acceptsPreorders && r.ownerId ? offeredFulfillment(fulfillment) : [],
    deliveryFee: r.deliveryFee ?? 0,
    deliveryArea: r.deliveryArea ?? "",
    acceptsEvents: (r.acceptsEvents ?? false) && !!r.ownerId,
    eventCapacity: r.eventCapacity ?? 0,
    eventDetails: r.eventDetails ?? "",
  };
}

/** What a customer can use now: nothing to order or ask while nobody can answer. */
async function servicesForCustomers(ctx: QueryCtx, r: Doc<"restaurants">) {
  const open = await takesBookings(ctx, { kind: "restaurant", doc: r });
  const services = restaurantServices(r);
  return { open, services: open ? services : { ...services, acceptsPreorders: false, methods: [], acceptsEvents: false } };
}

// ───────────────────────── public ─────────────────────────

/** Approved restaurants of a town, for tourists, a page at a time, with search and service filters. */
export const list = query({
  args: {
    tenantSlug: v.string(),
    paginationOpts: paginationOptsValidator,
    /** Matches name, cuisine, description, address or a menu category. */
    q: v.optional(v.string()),
    service: v.optional(v.union(v.literal("all"), v.literal("preorder"), v.literal("event"))),
    method: v.optional(v.union(v.literal("any"), v.literal("dine_in"), v.literal("pickup"), v.literal("delivery"))),
  },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "restaurants"))) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved"))
      .paginate({ ...args.paginationOpts, numItems: Math.min(24, args.paginationOpts.numItems) });
    const needle = (args.q ?? "").trim().toLowerCase().slice(0, 80);
    const service = args.service ?? "all";
    const method = args.method ?? "any";
    const cards = await Promise.all(result.page.map(async (r) => {
      const items = await itemsOf(ctx, r._id);
      const { services } = await servicesForCustomers(ctx, r);
      const categories = [...new Set(items.filter((i) => i.available).map((i) => i.category))];
      if (service === "preorder" && services.methods.length === 0) return null;
      if (service === "event" && !services.acceptsEvents) return null;
      if (method !== "any" && !services.methods.includes(method)) return null;
      if (needle && ![r.name, r.cuisine, r.description, r.address, ...categories].some((s) => s.toLowerCase().includes(needle))) return null;
      return {
        _id: r._id, name: r.name, cuisine: r.cuisine, description: r.description, address: r.address, openingHours: r.openingHours,
        location: r.location ?? null, photoUrl: await photoUrl(ctx, r.photoId, r.demoPhoto), ...services,
        dishes: items.filter((i) => i.available).length, priceRange: priceRange(items), categories,
      };
    }));
    // Filtered after paging, so a page can hold fewer rows than asked; the client keeps loading.
    // Kadao Trusted first on each page (G-08).
    return { ...result, page: cards.filter((c) => c !== null).sort((a, b) => Number(b.trusted) - Number(a.trusted)) };
  },
});

/** One approved restaurant and its menu (unavailable dishes are shown as such, never orderable). */
export const get = query({
  args: { tenantSlug: v.string(), restaurantId: v.string(), onDate: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "restaurants"))) return null;
    const id = ctx.db.normalizeId("restaurants", args.restaurantId);
    const r = id ? await ctx.db.get("restaurants", id) : null;
    if (!r || r.tenantId !== tenant._id || !restaurantListable(r)) return null;
    const { open, services } = await servicesForCustomers(ctx, r);
    const eventSettings = services.acceptsEvents && args.onDate ? await operationsVersionInForce(ctx, tenant._id, args.onDate) : null;
    return {
      _id: r._id, name: r.name, cuisine: r.cuisine, description: r.description, address: r.address, openingHours: r.openingHours,
      phone: r.phone, photoUrl: await photoUrl(ctx, r.photoId, r.demoPhoto), ...services,
      // Free listing (no owner yet): its own socials, reached through tracked links.
      contacts: r.ownerId === null ? listingContacts({ kind: "restaurant", doc: r }) : null,
      freeListing: r.ownerId === null,
      eventMaxDaysAhead: eventSettings && args.onDate
        ? (await settingsInForce(ctx, tenant, args.onDate, eventSettings)).config.restaurants.eventMaxDaysAhead
        : null,
      menu: await presentItems(ctx, r, await itemsOf(ctx, r._id), open),
    };
  },
});

export const categories = query({ args: {}, handler: async () => [...MENU_CATEGORIES] });

// ───────────────────────── owner ─────────────────────────

async function owner(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "restaurant:manage_listing");
  const restaurant = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
  return { me, restaurant };
}

async function ownRestaurant(ctx: QueryCtx) {
  const { me, restaurant } = await owner(ctx);
  if (!restaurant) throw new ConvexError({ code: "no_restaurant_listing" });
  return { me, restaurant };
}

const MAX_RIDERS = 30;

async function ridersOf(ctx: QueryCtx, restaurantId: Id<"restaurants">) {
  return await ctx.db.query("restaurantRiders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", restaurantId)).take(MAX_RIDERS);
}

export async function presentRider(ctx: QueryCtx, r: Doc<"restaurantRiders">) {
  return { _id: r._id, name: r.name, phone: r.phone, plate: r.plate, vehicle: r.vehicle, active: r.active, photoUrl: await photoUrl(ctx, r.photoId) };
}

/** The owner's restaurant and full menu (null until they create the listing). */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { restaurant: r } = await owner(ctx);
    if (!r) return null;
    return {
      restaurant: {
        _id: r._id, name: r.name, description: r.description, cuisine: r.cuisine, address: r.address, openingHours: r.openingHours,
        location: r.location ?? null, phone: r.phone, status: r.status, photoUrl: await photoUrl(ctx, r.photoId, r.demoPhoto), ...restaurantServices(r),
      },
      menu: await presentItems(ctx, r, await itemsOf(ctx, r._id), true),
      riders: await Promise.all((await ridersOf(ctx, r._id)).map((x) => presentRider(ctx, x))),
    };
  },
});

const riderFields = { name: v.string(), phone: v.string(), plate: v.string(), vehicle: v.string(), active: v.boolean() };

/** Add a rider, or change one (`riderId`). The customer sees the name, photo, vehicle and plate during delivery. */
export const saveRider = mutation({
  args: { riderId: v.optional(v.id("restaurantRiders")), ...riderFields },
  returns: v.id("restaurantRiders"),
  handler: async (ctx, args) => {
    const { restaurant } = await ownRestaurant(ctx);
    const name = args.name.trim();
    const phone = args.phone.replace(/[\s-]/g, "");
    const plate = args.plate.trim().toUpperCase();
    const vehicle = args.vehicle.trim();
    if (name.length < 2 || name.length > 60 || !/^\+?\d{7,15}$/.test(phone) || !/^[A-Z0-9 -]{3,12}$/.test(plate) || vehicle.length < 2 || vehicle.length > 40) {
      throw new ConvexError({ code: "invalid_rider" });
    }
    const fields = { name, phone, plate, vehicle, active: args.active };
    if (args.riderId) {
      const rider = await ctx.db.get("restaurantRiders", args.riderId);
      if (!rider || rider.restaurantId !== restaurant._id) throw new ConvexError({ code: "rider_not_found" });
      const othersActive = (await ridersOf(ctx, restaurant._id)).filter((r) => r.active && r._id !== rider._id).length;
      // Delivery is promised to customers: keep at least one active rider while it is on.
      if (!fields.active && othersActive === 0 && restaurant.fulfillment?.delivery) throw new ConvexError({ code: "last_rider" });
      await ctx.db.patch("restaurantRiders", rider._id, fields);
      return rider._id;
    }
    if ((await ridersOf(ctx, restaurant._id)).length >= MAX_RIDERS) throw new ConvexError({ code: "invalid_rider" });
    return await ctx.db.insert("restaurantRiders", { tenantId: restaurant.tenantId, restaurantId: restaurant._id, ...fields });
  },
});

export const setRiderPhoto = mutation({
  args: { riderId: v.id("restaurantRiders"), photoId: v.union(v.id("_storage"), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, restaurant } = await ownRestaurant(ctx);
    const rider = await ctx.db.get("restaurantRiders", args.riderId);
    if (!rider || rider.restaurantId !== restaurant._id) throw new ConvexError({ code: "rider_not_found" });
    await replacePhoto(ctx, me._id, rider.photoId, args.photoId);
    await ctx.db.patch("restaurantRiders", rider._id, { photoId: args.photoId ?? undefined });
    return null;
  },
});

/** First sign-in of a restaurant owner: create the listing. It stays hidden until the admin approves it. */
export const create = mutation({
  args: profileFields,
  handler: async (ctx, args) => {
    const { me, restaurant } = await owner(ctx);
    if (restaurant) throw new ConvexError({ code: "restaurant_exists" });
    const profile = cleanProfile(args);
    const id = await ctx.db.insert("restaurants", { tenantId: me.tenantId, ownerId: me._id, ...profile, status: "pending", acceptsPreorders: false });
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "Restaurant to approve", `${profile.name} was added by ${me.name}. Check it and approve it in Restaurants.`);
    return id;
  },
});

export const updateProfile = mutation({
  args: profileFields,
  handler: async (ctx, args) => {
    const { restaurant } = await ownRestaurant(ctx);
    const profile = cleanProfile(args);
    // Once weekly hours are set, the shown text always follows them.
    await ctx.db.patch("restaurants", restaurant._id, restaurant.hours ? { ...profile, openingHours: formatOpeningHours(restaurant.hours) } : profile);
    return null;
  },
});

const pinArg = v.union(v.object({ lat: v.number(), lng: v.number() }), v.null());

async function savePin(ctx: MutationCtx, id: Id<"restaurants">, location: { lat: number; lng: number } | null) {
  if (location && !inServiceArea(location.lat, location.lng)) throw new ConvexError({ code: "invalid_restaurant_location" });
  await ctx.db.patch("restaurants", id, { location: location ?? undefined });
}

/** The owner's map pin: the restaurant shows on the Explore map and can be picked as a ride's drop-off. Null removes it. */
export const setLocation = mutation({
  args: { location: pinArg },
  returns: v.null(),
  handler: async (ctx, { location }) => {
    const { restaurant } = await ownRestaurant(ctx);
    await savePin(ctx, restaurant._id, location);
    return null;
  },
});

const hoursArg = v.object({ open: v.string(), close: v.string(), closedDays: v.array(v.number()) });

/** Weekly opening hours. Pre-orders are then accepted only for times inside them. */
export const updateHours = mutation({
  args: { hours: hoursArg },
  returns: v.null(),
  handler: async (ctx, { hours }) => {
    const { restaurant } = await ownRestaurant(ctx);
    if (!openingHoursValid(hours)) throw new ConvexError({ code: "invalid_opening_hours" });
    const clean = { ...hours, closedDays: [...hours.closedDays].sort((a, b) => a - b) };
    await ctx.db.patch("restaurants", restaurant._id, { hours: clean, openingHours: formatOpeningHours(clean) });
    return null;
  },
});

/** What the restaurant offers: pre-orders (dine-in, pickup, delivery) and event-space inquiries. */
export const updateServices = mutation({
  args: {
    acceptsPreorders: v.boolean(),
    fulfillment: v.object({ dineIn: v.boolean(), pickup: v.boolean(), delivery: v.boolean() }),
    deliveryFee: v.number(),
    deliveryArea: v.string(),
    acceptsEvents: v.boolean(),
    eventCapacity: v.number(),
    eventDetails: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { restaurant } = await ownRestaurant(ctx);
    const activeRiders = (await ridersOf(ctx, restaurant._id)).filter((r) => r.active).length;
    const problems = serviceSettingsProblems({ ...args, activeRiders });
    if (problems.length) throw new ConvexError({ code: "invalid_services", fields: problems });
    await ctx.db.patch("restaurants", restaurant._id, {
      ...args, deliveryArea: args.deliveryArea.trim(), eventDetails: args.eventDetails.trim(),
      eventCapacity: args.acceptsEvents ? args.eventCapacity : 0,
    });
    return null;
  },
});

async function replacePhoto(ctx: MutationCtx, profileId: Id<"profiles">, oldId: Id<"_storage"> | undefined, newId: Id<"_storage"> | null) {
  if (newId && newId !== oldId) {
    await attachOwnedUpload(ctx, newId, profileId, "restaurant_photo");
    await assertPhoto(ctx, newId);
  }
  if (oldId && oldId !== newId) await ctx.storage.delete(oldId);
}

export const setPhoto = mutation({
  args: { photoId: v.union(v.id("_storage"), v.null()) },
  handler: async (ctx, args) => {
    const { me, restaurant } = await ownRestaurant(ctx);
    await replacePhoto(ctx, me._id, restaurant.photoId, args.photoId);
    await ctx.db.patch("restaurants", restaurant._id, { photoId: args.photoId ?? undefined });
    return null;
  },
});

async function ownItem(ctx: QueryCtx, itemId: Id<"menuItems">) {
  const { me, restaurant } = await ownRestaurant(ctx);
  const item = await ctx.db.get("menuItems", itemId);
  // Another restaurant's item looks the same as a missing one (TC-P2-12-03).
  if (!item || item.restaurantId !== restaurant._id) throw new ConvexError({ code: "menu_item_not_found" });
  return { me, restaurant, item };
}

const itemFields = { name: v.string(), description: v.string(), category: v.string(), price: v.number(), serves: v.union(v.number(), v.null()), available: v.boolean() };

/** Add a dish, or change one (`itemId`). A new price applies only to orders placed after the change. */
export const saveMenuItem = mutation({
  args: { itemId: v.optional(v.id("menuItems")), ...itemFields },
  handler: async (ctx, args) => {
    const { itemId, ...fields } = args;
    const problems = menuItemProblems(fields);
    if (problems.length) throw new ConvexError({ code: "invalid_menu_item", fields: problems });
    const clean = { ...fields, name: fields.name.trim(), description: fields.description.trim() };
    if (itemId) {
      const { item } = await ownItem(ctx, itemId);
      await ctx.db.patch("menuItems", item._id, clean);
      return item._id;
    }
    const { restaurant } = await ownRestaurant(ctx);
    if ((await itemsOf(ctx, restaurant._id)).length >= MAX_ITEMS) throw new ConvexError({ code: "menu_full" });
    return await ctx.db.insert("menuItems", { tenantId: restaurant.tenantId, restaurantId: restaurant._id, ...clean });
  },
});

export const setMenuItemPhoto = mutation({
  args: { itemId: v.id("menuItems"), photoId: v.union(v.id("_storage"), v.null()) },
  handler: async (ctx, args) => {
    const { me, item } = await ownItem(ctx, args.itemId);
    await replacePhoto(ctx, me._id, item.photoId, args.photoId);
    await ctx.db.patch("menuItems", item._id, { photoId: args.photoId ?? undefined });
    return null;
  },
});

/** Remove a dish. Orders keep their own copy of name and price (P2-13), so history is unaffected. */
export const removeMenuItem = mutation({
  args: { itemId: v.id("menuItems") },
  handler: async (ctx, args) => {
    const { item } = await ownItem(ctx, args.itemId);
    if (item.photoId) await ctx.storage.delete(item.photoId);
    await ctx.db.delete("menuItems", item._id);
    return null;
  },
});

// ───────────────────────── admin ─────────────────────────

async function adminRestaurantRow(ctx: QueryCtx, r: Doc<"restaurants">) {
  const ownerProfile = r.ownerId ? await ctx.db.get("profiles", r.ownerId) : null;
  return {
    _id: r._id, name: r.name, cuisine: r.cuisine, address: r.address, phone: r.phone, status: r.status, location: r.location ?? null, ...restaurantServices(r),
    permit: r.permit ?? null,
    /** What the super admin edits (listingAdmin.save). */
    details: {
      description: r.description, openingHours: r.openingHours, facebookUrl: r.facebookUrl ?? "", instagramUrl: r.instagramUrl ?? "",
      websiteUrl: r.websiteUrl ?? "", businessEmail: r.businessEmail ?? "",
    },
    owner: ownerProfile?.tenantId === r.tenantId ? { name: ownerProfile.name, username: ownerProfile.username } : null,
    dishes: (await itemsOf(ctx, r._id)).length,
    ...(await strikeSummary(ctx, r.tenantId, r._id)),
  };
}

/** Compatibility for older admin clients during rollout. */
export const adminList = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = [];
    for (const status of ["pending", "approved", "suspended"] as const) {
      const docs = await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).take(200);
      for (const r of docs) rows.push(await adminRestaurantRow(ctx, r));
    }
    return rows;
  },
});

export const adminPage = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.optional(v.union(v.literal("pending"), v.literal("approved"), v.literal("suspended"))),
    search: v.optional(v.string()),
    /** Free listings (no owner) or listings with an owner. */
    ownership: v.optional(v.union(v.literal("free"), v.literal("owned"))),
  },
  handler: async (ctx, { paginationOpts, status, search, ownership }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const numItems = Math.max(1, Math.min(20, Math.floor(paginationOpts.numItems) || 10));
    const listed = ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => {
      const tenant = q.eq("tenantId", me.tenantId);
      return status ? tenant.eq("status", status) : tenant;
    });
    const needle = search?.trim().toLowerCase().slice(0, 160);
    if (!needle && !ownership) {
      const result = await listed.paginate({ ...paginationOpts, numItems, maximumRowsRead: 40, maximumBytesRead: 1024 * 1024 });
      return { ...result, page: await Promise.all(result.page.map((r) => adminRestaurantRow(ctx, r))) };
    }
    // Filter the whole town first, then page: filtering one page at a time hid every match further down the list.
    const found = (await Promise.all((await listed.take(MAX_ADMIN_SEARCH)).map(async (r) => {
      if (ownership && (ownership === "free") !== (r.ownerId === null)) return null;
      const has = (...values: (string | undefined)[]) => values.some((value) => value?.toLowerCase().includes(needle ?? ""));
      if (has(r.name, r.cuisine, r.address)) return r;
      const ownerProfile = r.ownerId ? await ctx.db.get("profiles", r.ownerId) : null;
      return ownerProfile?.tenantId === r.tenantId && has(ownerProfile.name, ownerProfile.username) ? r : null;
    }))).filter((r) => r !== null);
    // The cursor is the number of matches already shown.
    const from = Math.max(0, Math.floor(Number(paginationOpts.cursor)) || 0);
    const next = from + numItems;
    return {
      page: await Promise.all(found.slice(from, next).map((r) => adminRestaurantRow(ctx, r))),
      isDone: next >= found.length,
      continueCursor: String(next),
    };
  },
});

/** Staff set the map pin too, also for a free listing that has no owner. Logged in the activity log. */
export const adminSetLocation = mutation({
  args: { restaurantId: v.id("restaurants"), location: pinArg },
  returns: v.null(),
  handler: async (ctx, { restaurantId, location }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const r = await ctx.db.get("restaurants", restaurantId);
    requireInTown(r, me, "restaurant_not_found");
    await savePin(ctx, r._id, location);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "restaurant.set_location", entity: "restaurants", entityId: r._id, detail: location ? `${location.lat}, ${location.lng}` : "removed" });
    return null;
  },
});

/** Approve, suspend or reinstate a restaurant. Logged in the activity log. */
export const setStatus = mutation({
  args: { restaurantId: v.id("restaurants"), status: v.union(v.literal("approved"), v.literal("suspended"), v.literal("pending")) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const r = await ctx.db.get("restaurants", args.restaurantId);
    requireInTown(r, me, "restaurant_not_found");
    if (r.status === args.status) return null;
    requireNotAboutMe(me, r.ownerId);
    await ctx.db.patch("restaurants", r._id, { status: args.status });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "restaurant.set_status", entity: "restaurants", entityId: r._id, detail: `${r.status} -> ${args.status}` });
    if (r.ownerId) {
      const title = args.status === "approved" ? "Your restaurant is listed" : args.status === "suspended" ? "Your restaurant is hidden" : "Your restaurant is under review";
      const body = args.status === "approved" ? `${r.name} is now visible to tourists on Kadao.` : args.status === "suspended" ? `${r.name} is hidden from tourists. Contact the Kadao admin.` : `${r.name} is waiting for the Kadao admin's review.`;
      await addNotification(ctx, { tenantId: r.tenantId, profileId: r.ownerId, title, body });
    }
    return null;
  },
});
