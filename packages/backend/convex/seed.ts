import { BOLINAO_PILOT, pesos, quoteRide, quoteStayTotal } from "@kadao/core";
import { v } from "convex/values";

import { api, components, internal } from "./_generated/api";
import { env, internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { activeBookingForDriver, joinLines, openOfferForDriver } from "./lib/dispatch";
import { appendCredit } from "./lib/ledger";
import { destinationCoordinates, ridePlaces, terminalPlace } from "./lib/rideRoutes";
import { fareTableFor, settingsInForce } from "./lib/tenant";
import { stayQuote } from "./lib/stayInventory";
import { tablesFor } from "./lib/tableRules";
import { DAY_MS, localDate } from "./lib/time";

/**
 * Demo seed for the Bolinao tenant. All fares, fees and emergency numbers are EXAMPLES,
 * pending LGU approval. Run with:
 *   npx convex run seed:run
 */
const DRIVER_NAMES = [
  "Ricardo Del Mar", "Marco Santos", "Juan Dela Cruz", "Leo Ramos", "Ben Aquino", "Rico Villanueva", "Nestor Garcia",
  "Arnel Reyes", "Danilo Cruz", "Romeo Bautista", "Jun Mendoza", "Edwin Flores", "Ramon Castillo", "Boyet Navarro", "Toto Pascual",
];

export const DEMO_PASSWORD = "Bolinao-Demo-2026";

/**
 * Demo accounts that can read personal details, move money, approve fees or wipe data. On a hosted
 * demo they never use the shared password (it is in the source and, with demo logins on, in the web
 * bundle): they use DEMO_STAFF_PASSWORD from the deployment's env, or are not created at all.
 */
export const PRIVILEGED_DEMO_USERNAMES = ["admin", "superadmin", "lgu", "accountant"] as const;

/** The password a demo login gets, or null when a privileged one has no staff password on this deployment. */
export function demoPasswordFor(username: string, local: boolean): string | null {
  if (local || !(PRIVILEGED_DEMO_USERNAMES as readonly string[]).includes(username)) return DEMO_PASSWORD;
  const staff = env.DEMO_STAFF_PASSWORD ?? "";
  return staff.length >= 12 && staff !== DEMO_PASSWORD ? staff : null;
}

/** Bundled sample photos (apps/web/public/restaurant-demo, credits in CREDITS.md there). */
const RESTAURANT_PHOTOS: Record<string, string> = { "Kubo sa Dagat": "kubo-sa-dagat", "Lighthouse Grill": "lighthouse-grill", "Bolinao Bay Pavilion": "bolinao-bay-pavilion" };
const DISH_PHOTOS: Record<string, string> = {
  "Grilled bangus": "grilled-bangus", "Sinigang na hipon": "sinigang-na-hipon", "Inihaw na pusit": "inihaw-na-pusit", Pinakbet: "pinakbet",
  "Garlic rice": "garlic-rice", "Boodle set for 4": "boodle-set", "Buko juice": "buko-juice", "Halo-halo": "halo-halo",
  "Pork barbecue (3 sticks)": "pork-barbecue", "Chicken inasal": "chicken-inasal", "Pancit canton": "pancit-canton", "Iced tea pitcher": "iced-tea",
  "Pancit bihon tray": "pancit-bihon", "Lumpiang shanghai tray": "lumpiang-shanghai", "Leche flan tray": "leche-flan", Tapsilog: "tapsilog",
};
const demoPhoto = (photos: Record<string, string>, name: string) => (photos[name] ? { demoPhoto: `/restaurant-demo/${photos[name]}.webp` } : {});

/** Add wallet credit and an assigned ride for the tourist dashboard on a seeded demo. */
export const touristDashboardExamples = internalMutation({
  args: {},
  returns: v.object({ promotionAdded: v.boolean(), tripAdded: v.boolean() }),
  handler: async (ctx) => {
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
    if (!local && env.DEMO_MODE !== "true") throw new Error("Tourist examples require a demo deployment.");
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", BOLINAO_PILOT.id)).unique();
    const tourist = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
    if (!tenant || !tourist || tourist.tenantId !== tenant._id || tourist.activeRole !== "tourist") throw new Error("Seed the Bolinao demo first.");

    const tenantId = tenant._id;
    const touristId = tourist._id;
    const promoRef = "demo:patar-welcome-discount";
    const promo = await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", touristId))
      .filter((q) => q.eq(q.field("ref"), promoRef)).first();
    if (!promo) {
      await appendCredit(ctx, { tenantId, profileId: touristId, kind: "credit_promo", amount: pesos(50), ref: promoRef });
      await ctx.db.insert("notifications", {
        tenantId, profileId: touristId, type: "promotion", title: "Patar Welcome Discount",
        body: "₱50 credit for booking fees.", bookingId: null, read: false,
      });
    }

    const tripCode = "BLN-WL8T";
    const existing = await ctx.db.query("bookings").withIndex("by_tripCode", (q) => q.eq("tripCode", tripCode)).first();
    const live = await Promise.all((["pending_payment", "offering", "accepted", "in_progress"] as const).map((status) =>
      ctx.db.query("bookings").withIndex("by_touristId_and_status", (q) => q.eq("touristId", touristId).eq("status", status)).first(),
    ));
    if (live.some((booking) => booking && booking._id !== existing?._id)) {
      return { promotionAdded: !promo, tripAdded: false };
    }

    const terminal = await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).first();
    if (!terminal) throw new Error("The demo terminal is missing.");
    const places = await ridePlaces(ctx, tenantId);
    const pickup = places.find((place) => place.id === terminalPlace);
    const destination = places.find((place) => place.id === "patar");
    if (!pickup?.location || !destination?.location) throw new Error("The demo route is missing its pins.");
    if (existing) {
      if (existing.touristId === touristId && existing.tenantId === tenantId &&
          (existing.status === "accepted" || existing.status === "in_progress")) {
        await ctx.db.patch("bookings", existing._id, {
          pickupLocation: existing.pickupLocation ?? pickup.location,
          dropoffLocation: existing.dropoffLocation ?? destination.location,
          dropoffName: existing.dropoffName ?? destination.name,
        });
      }
      return { promotionAdded: !promo, tripAdded: false };
    }
    const queues = await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) => q.eq("terminalId", terminal._id)).take(2);
    const queued = new Set(queues.flatMap((queue) => queue.line));
    const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).take(20);
    for (const driver of drivers) {
      if (queued.has(driver._id) || await activeBookingForDriver(ctx, driver._id) || await openOfferForDriver(ctx, driver._id)) continue;
      const profile = await ctx.db.get("profiles", driver.profileId);
      if (!profile || profile.suspended || !/^driver\d{2}$/.test(profile.username)) continue;
      const today = localDate(Date.now());
      const fares = await fareTableFor(ctx, tenantId, today);
      const settings = await settingsInForce(ctx, tenant, today);
      const q = quoteRide(fares, "patar", settings.config);
      const bookingId = await ctx.db.insert("bookings", {
        tenantId, touristId, terminalId: terminal._id, kind: "ride", status: "accepted", pickup: terminal.name,
        pickupPlace: pickup.id, pickupLocation: pickup.location,
        destinationSlug: destination.id, dropoffName: destination.name, dropoffLocation: destination.location,
        tourId: null, driverId: driver._id, tripCode,
        quote: { fare: q.fare, bookingFee: q.bookingFee, deposit: q.deposit, total: q.total, driverShare: q.split.driver,
          platformShare: q.split.platform, fareTableVersion: q.fareTableVersion, settingsVersion: settings.version },
      });
      await ctx.db.insert("payments", {
        tenantId, bookingId, profileId: touristId, method: "gcash", amount: q.bookingFee,
        creditApplied: 0, reference: "DEMO-GCASH-TOURIST-DASHBOARD", status: "paid",
      });
      return { promotionAdded: !promo, tripAdded: true };
    }
    return { promotionAdded: !promo, tripAdded: false };
  },
});

/** Seed stays, reviews and a promotion for the tourist account on the local demo. */
export const touristStayExamples = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL)) {
      throw new Error("Tourist stay examples require a local deployment.");
    }
    const tourist = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
    const owner = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique();
    if (!tourist || !owner || tourist.activeRole !== "tourist" || owner.tenantId !== tourist.tenantId) throw new Error("Seed the demo accounts first.");
    const tenantId = tourist.tenantId;
    const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", tenantId).eq("ownerId", owner._id)).first();
    if (!resort) throw new Error("Missing the demo resort.");
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(2);
    if (rooms.length < 2) throw new Error("Missing the demo rooms.");
    const now = Date.now();
    const day = (offset: number) => localDate(now + offset * DAY_MS);
    const examples = [
      { marker: "DEMO-STAY-HISTORY", from: -12, to: -10, room: rooms[0]!, status: "confirmed", rating: 5, review: "Easy check-in and a quiet room.", moderation: "approved" },
      { marker: "DEMO-STAY-REVIEW", from: -6, to: -4, room: rooms[1]!, status: "confirmed", rating: 2, review: "The room was clean, but it was too noisy at night.", moderation: "pending" },
      { marker: "DEMO-STAY-REVIEWABLE", from: -3, to: -1, room: rooms[0]!, status: "confirmed" },
      { marker: "DEMO-STAY-UPCOMING", from: 2, to: 4, room: rooms[0]!, status: "confirmed" },
      { marker: "DEMO-STAY-REQUEST", from: 5, to: 7, room: rooms[1]!, status: "requested" },
    ] as const;
    const prior = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", tourist._id)).take(100);
    const promos = resort.promos ?? [];
    const demoPromos = [
      { id: "demo-stay-discount", name: "Demo Patar stay discount", percent: 15, from: day(0), through: day(30) },
      { id: "demo-stay-coast-10", name: "Patar Coastal Escape", percent: 10, from: day(0), through: day(30) },
      { id: "demo-stay-flat-300", name: "Patar Stay Saver", percent: 0, flatAmount: pesos(300), from: day(0), through: day(30) },
    ];
    const missingPromos = demoPromos.filter((promo) => !promos.some((item) => item.id === promo.id)).slice(0, Math.max(0, 20 - promos.length));
    if (missingPromos.length) {
      await ctx.db.patch("resorts", resort._id, { promos: [...promos, ...missingPromos] });
    }
    // Keep the new demo vouchers available for interactive redemption.
    const pricedResort = { ...resort, promos: [...promos.filter((promo) => promo.id !== "demo-stay-coast-10" && promo.id !== "demo-stay-flat-300"),
      ...missingPromos.filter((promo) => promo.id === "demo-stay-discount")] };
    let stays = 0;
    let reviews = 0;
    for (const example of examples) {
      if (prior.some((record) => record.resortId === resort._id && record.message === example.marker)) continue;
      const checkIn = day(example.from);
      const checkOut = day(example.to);
      const stayId = await ctx.db.insert("resortBookings", {
        tenantId, resortId: resort._id, roomId: example.room._id, touristId: tourist._id,
        checkIn, checkOut, guests: 2, status: example.status, message: example.marker, pickupBookingId: null,
        ...("review" in example ? { completedAt: Date.now() } : {}),
        stayPrice: stayQuote(pricedResort, example.room, checkIn, checkOut),
      });
      stays++;
      if ("review" in example) {
        await ctx.db.insert("stayReviews", {
          tenantId, resortId: resort._id, stayId, authorId: tourist._id, rating: example.rating,
          comment: example.review, photos: [], status: example.moderation,
        });
        reviews++;
      }
    }
    return { stays, reviews, resortId: resort._id };
  },
});

/** Attach labeled demo media and editable room descriptions to the local Patar listing. */
export const touristStayMediaExamples = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL)) {
      throw new Error("Stay media examples require a local deployment.");
    }
    const owner = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique();
    if (!owner) throw new Error("The demo resort owner is missing.");
    const resort = await ctx.db.query("resorts")
      .withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", owner.tenantId).eq("ownerId", owner._id)).first();
    if (resort?.name !== "Patar Seaside Cottages") throw new Error("The Patar demo listing is missing.");
    if (resort.demoMedia) return { updated: false, resortId: resort._id };
    await ctx.db.patch("resorts", resort._id, {
      demoMedia: "patar-cottages",
      ...(resort.description.startsWith("Beachfront cottages on Patar's white sand")
        ? { description: "A demo beachfront stay near Patar White Sand Beach. Choose a fan-cooled room for two or an air-conditioned family room for up to five. The listing is set up for testing room availability, booking requests, and resort promos." } : {}),
    });
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const descriptions: Record<string, string> = {
      "Standard room": "Fan-cooled room for two with a double bed, screened windows, and a private shower.",
      "Family room": "Air-conditioned room for up to five, with two double beds, a pull-out bed, a private bathroom, and a small dining nook.",
    };
    for (const room of rooms) {
      const description = descriptions[room.name];
      if (description && !room.description) await ctx.db.patch("rooms", room._id, { description });
    }
    return { updated: true, resortId: resort._id };
  },
});

/** Add up to two sample photos to the approved Patar demo review. */
export const touristStayReviewPhoto = internalMutation({
  args: { photoId: v.optional(v.id("_storage")) },
  handler: async (ctx, { photoId }) => {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL)) {
      throw new Error("Review sample photos require a local deployment.");
    }
    const tourist = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
    if (!tourist) throw new Error("Seed the local tourist first.");
    const stay = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", tourist._id))
      .filter((q) => q.eq(q.field("message"), "DEMO-STAY-HISTORY")).first();
    const review = stay ? await ctx.db.query("stayReviews").withIndex("by_stayId", (q) => q.eq("stayId", stay._id)).unique() : null;
    if (!review || review.authorId !== tourist._id || review.status !== "approved" || review.comment !== "Easy check-in and a quiet room.") {
      throw new Error("Seed the approved Patar stay review first.");
    }
    if (!photoId) return { uploadUrl: review.photos.length < 2 ? await ctx.storage.generateUploadUrl() : null, photos: review.photos.length };
    if (review.photos.includes(photoId)) return { uploadUrl: null, photos: review.photos.length };
    const file = await ctx.db.system.get("_storage", photoId);
    if (review.photos.length >= 2 || !file || file.contentType !== "image/webp" || file.size > 900_000) {
      throw new Error("Expected an unused demo WebP photo under 900 KB.");
    }
    const photos = [...review.photos, photoId];
    await ctx.db.patch("stayReviews", review._id, { photos });
    return { uploadUrl: null, photos: photos.length };
  },
});

const SAMPLE_GUEST_PREFIX = "sample-guest-";
const SAMPLE_MARKER = "BLN-SAMPLE-01";

/**
 * Paid sample bookings so the Sales, refunds and credit pages have something to show. They belong
 * to three sample guests (no sign-in), never to the `tourist` demo account, so its checkout keeps
 * starting from zero credit. Every row follows the real rules: each paid booking has a payment, and
 * the cancelled one was refunded to credit through the ledger. Idempotent.
 */
export async function seedSampleSales(ctx: MutationCtx) {
  if (await ctx.db.query("bookings").withIndex("by_tripCode", (q) => q.eq("tripCode", SAMPLE_MARKER)).first()) return { inserted: false };
  const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", BOLINAO_PILOT.id)).unique();
  if (!tenant) throw new Error("Seed the Bolinao demo first.");
  const terminal = (await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).first())!;
  const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(15);
  const tour = await ctx.db.query("tours").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).first();
  const table = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
  if (drivers.length < 4 || !tour || !table) throw new Error("The samples need four approved drivers, a tour and a fare table.");
  // The last drivers in the list, so the demo's driver01 starts the day with no trips.
  const [d1, d2, d3, d4] = drivers.slice(-4) as [typeof drivers[number], typeof drivers[number], typeof drivers[number], typeof drivers[number]];

  const guests = [];
  for (const [i, name] of ["Ana Reyes", "Jon Cruz", "Lia Santos"].entries()) {
    guests.push(await ctx.db.insert("profiles", {
      tenantId: tenant._id, userId: null, username: `${SAMPLE_GUEST_PREFIX}${i + 1}`, name,
      phone: `+63 917 000 00${i + 1}0`, roles: ["tourist"], activeRole: "tourist", suspended: false,
    }));
  }
  const [ana, jon, lia] = guests as [typeof guests[number], typeof guests[number], typeof guests[number]];
  const { bookingFee, driverShareOfBookingFee, tourServiceFee } = BOLINAO_PILOT.fees;
  const fareOf = (slug: string) => table.entries.find((e) => e.destinationSlug === slug)?.fare ?? pesos(50);
  const rideQuote = (slug: string) => {
    const fare = fareOf(slug);
    return { fare, bookingFee, deposit: 0, total: fare + bookingFee, driverShare: fare + driverShareOfBookingFee, platformShare: bookingFee - driverShareOfBookingFee, fareTableVersion: table.version, settingsVersion: 1 };
  };

  type Sample = { code: string; guest: typeof ana; driver: typeof d1; status: "completed" | "cancelled" | "no_show"; method: "gcash" | "maya"; slug: string | null };
  const samples: Sample[] = [
    { code: SAMPLE_MARKER, guest: ana, driver: d1, status: "completed", method: "gcash", slug: "patar" },
    { code: "BLN-SAMPLE-02", guest: jon, driver: d2, status: "completed", method: "maya", slug: "lighthouse" },
    { code: "BLN-SAMPLE-03", guest: lia, driver: d3, status: "completed", method: "gcash", slug: null },
    { code: "BLN-SAMPLE-04", guest: ana, driver: d4, status: "cancelled", method: "gcash", slug: "falls" },
    { code: "BLN-SAMPLE-05", guest: jon, driver: d1, status: "no_show", method: "maya", slug: "enchanted-cave" },
  ];
  for (const sm of samples) {
    const isTour = sm.slug === null;
    const quote = isTour
      ? { fare: tour.price, bookingFee: tourServiceFee, deposit: 0, total: tour.price + tourServiceFee, driverShare: tour.price, platformShare: tourServiceFee, fareTableVersion: table.version, settingsVersion: 1 }
      : rideQuote(sm.slug!);
    const bookingId = await ctx.db.insert("bookings", {
      tenantId: tenant._id, touristId: sm.guest, terminalId: terminal._id, kind: isTour ? "tour" : "ride", status: sm.status,
      pickup: "Sample guest pick-up", destinationSlug: sm.slug, tourId: isTour ? tour._id : null,
      driverId: sm.status === "cancelled" ? null : sm.driver._id, quote, tripCode: sm.code,
    });
    await ctx.db.insert("payments", {
      tenantId: tenant._id, bookingId, profileId: sm.guest, method: sm.method, amount: quote.bookingFee, creditApplied: 0,
      reference: `DEMO-${sm.method.toUpperCase()}-${sm.code}`, status: "paid",
    });
    // Cancelled after payment: the fee went back as in-app credit, exactly like bookings.cancel.
    if (sm.status === "cancelled") {
      await appendCredit(ctx, { tenantId: tenant._id, profileId: sm.guest, kind: "credit_cancellation", amount: quote.bookingFee, ref: bookingId });
    }
  }
  return { inserted: true };
}

/** Add the sample sales to an existing demo deployment without resetting it. Demo deployments only. */
export const sampleSales = internalMutation({
  args: {},
  handler: async (ctx) => {
    const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
    if (!local && env.DEMO_MODE !== "true") throw new Error("Demo deployments only (DEMO_MODE=true).");
    return await seedSampleSales(ctx);
  },
});

/**
 * Demo tourist showcase: a filled-in profile, credit history, favorites and one booking of each
 * kind in a different state, so My bookings, Wallet, Favorites and Account have something to show.
 * Run after the seed (the demo reset does it); kept out of the base seed so tests start clean.
 */
export async function seedTouristShowcase(ctx: MutationCtx) {
  const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", BOLINAO_PILOT.id)).unique())!;
  const tenantId = tenant._id;
  const touristId = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!._id;
  const kubo = (await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).take(20)).find((r) => r.name === "Kubo sa Dagat")!._id;
  const bookingFee = pesos(10);
  if ((await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", touristId)).take(50)).some((o) => o.code === "R-DEMO02")) return { added: false };
  // Demo tourist showcase: a filled-in profile, credit history, favorites and one booking of each
  // kind in a different state, so My bookings, Wallet, Favorites and Account have something to show.
  await ctx.db.patch("profiles", touristId, {
    phone: "09171234567",
    address: { street: "", city: "Quezon City", province: "Metro Manila" },
    emergencyContact: { name: "Ana Reyes", relationship: "Sister", phone: "09187654321" },
  });
  await appendCredit(ctx, { tenantId, profileId: touristId, kind: "credit_promo", amount: pesos(50), ref: "demo-welcome-promo" });

  const patar = (await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(10)).find((r) => r.name === "Patar Seaside Cottages")!;
  const patarRoom = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", patar._id)).take(5)).find((r) => r.name === "Standard room")!;
  const checkIn = localDate(Date.now() + 5 * DAY_MS);
  const checkOut = localDate(Date.now() + 7 * DAY_MS);
  const stayPrice = stayQuote(patar, patarRoom, checkIn, checkOut);
  await ctx.db.insert("resortBookings", {
    tenantId, resortId: patar._id, roomId: patarRoom._id, touristId, checkIn, checkOut, guests: 2, stayPrice, status: "confirmed", pickupBookingId: null,
    stayQuote: quoteStayTotal({ stayTotal: stayPrice.total, nights: 2, depositPercent: 30, bookingFee: pesos(10) }),
  });

  // A pickup order the kitchen is cooking now (paid, held for the restaurant until served).
  const halo = (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", kubo)).take(20)).find((d) => d.name === "Halo-halo")!;
  const soon = Date.now() + 60 * 60 * 1000;
  const soonManila = new Date(soon + 8 * 60 * 60 * 1000);
  const cookingItems = [{ menuItemId: halo._id, name: halo.name, price: halo.price, qty: 2 }];
  const cookingTotal = halo.price * 2;
  const cookingId = await ctx.db.insert("restaurantOrders", {
    tenantId, restaurantId: kubo, touristId, date: localDate(soon),
    time: `${String(soonManila.getUTCHours()).padStart(2, "0")}:${String(soonManila.getUTCMinutes()).padStart(2, "0")}`,
    pax: 1, note: "Less ice, please.", items: cookingItems, quote: { itemsTotal: cookingTotal, deliveryFee: 0, bookingFee, total: cookingTotal + bookingFee },
    fulfillment: "pickup", status: "cooking", code: "R-DEMO02",
    phaseAt: { confirmed: Date.now() - 20 * 60 * 1000, preparing: Date.now() - 12 * 60 * 1000, cooking: Date.now() - 5 * 60 * 1000 },
  });
  const cookingCharge = await ctx.db.insert("gatewayCharges", {
    tenantId, profileId: touristId, subject: { kind: "restaurantOrder", id: cookingId }, business: { kind: "restaurant", id: kubo },
    method: "maya", charged: cookingTotal + bookingFee, creditApplied: 0, businessShare: cookingTotal, kadaoFee: bookingFee,
    status: "held", refunded: 0, reference: "DEMO-MAYA-R-DEMO02",
  });
  await ctx.db.patch("restaurantOrders", cookingId, { chargeId: cookingCharge });

  // An accepted guide tour in three days.
  const lorna = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).first();
  if (lorna) {
    await ctx.db.insert("guideBookings", {
      tenantId, guideId: lorna._id, touristId, date: localDate(Date.now() + 3 * DAY_MS), startTime: "08:00", groupSize: 2,
      request: { kind: "hourly", hours: 3, photoAddOn: false }, quote: { lines: [{ label: "3 hours", amount: pesos(1200) }], total: pesos(1200) },
      note: "Patar and the lighthouse, please.", status: "accepted", itinerary: "8:00 Patar Beach · 9:30 Cape Bolinao Lighthouse · 10:30 back to town",
    });
  }

  // Favorites of each kind.
  const firstTour = (await ctx.db.query("tours").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(1))[0];
  for (const [kind, targetId] of [["restaurant", kubo], ["dish", halo._id], ["stay", patar._id], ...(firstTour ? [["tour", firstTour._id]] : [])] as [Doc<"favorites">["kind"], string][]) {
    await ctx.db.insert("favorites", { tenantId, profileId: touristId, kind, targetId });
  }

  await seedBusinessShowcase(ctx, { tenantId, touristId, kubo, patar, patarRoom });
  return { added: true };
}

/** Manila "HH:MM" and date of an instant. */
function manilaClock(at: number) {
  const m = new Date(at + 8 * 60 * 60 * 1000);
  return { date: localDate(at), time: `${String(m.getUTCHours()).padStart(2, "0")}:${String(m.getUTCMinutes()).padStart(2, "0")}` };
}

/**
 * Demo history for the business dashboards (restaurant and resort owners): a week of served
 * orders and completed stays (earned), one order and one stay request waiting for an answer,
 * a guest staying tonight with the deposit held, an event inquiry and a stay inquiry.
 */
async function seedBusinessShowcase(ctx: MutationCtx, s: { tenantId: Id<"tenants">; touristId: Id<"profiles">; kubo: Id<"restaurants">; patar: Doc<"resorts">; patarRoom: Doc<"rooms"> }) {
  const { tenantId, touristId, kubo, patar, patarRoom } = s;
  // Demo: Kubo sa Dagat has set weekly hours, so pre-orders outside them are refused.
  await ctx.db.patch("restaurants", kubo, { hours: { open: "10:00", close: "21:00", closedDays: [] }, openingHours: "10:00 AM - 9:00 PM daily" });
  const bookingFee = pesos(10);
  const dishes = (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", kubo)).take(20)).filter((d) => d.available);
  const now = Date.now();

  async function order(n: number, at: number, status: "served" | "requested", fulfillment: "dine_in" | "pickup") {
    const picks = [dishes[n % dishes.length]!, dishes[(n + 2) % dishes.length]!];
    const items = picks.map((d, i) => ({ menuItemId: d._id, name: d.name, price: d.price, qty: 1 + ((n + i) % 2) }));
    const itemsTotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const { date, time } = manilaClock(at);
    const id = await ctx.db.insert("restaurantOrders", {
      tenantId, restaurantId: kubo, touristId, date, time, pax: 2, note: "", items, fulfillment,
      quote: { itemsTotal, deliveryFee: 0, bookingFee, total: itemsTotal + bookingFee }, code: `R-HIST${n}`, status,
      ...(status === "served"
        ? { phaseAt: { confirmed: at - 3 * 60 * 60 * 1000, preparing: at - 60 * 60 * 1000, cooking: at - 40 * 60 * 1000, ready: at - 10 * 60 * 1000, served: at } }
        : { respondBy: now + 90 * 60 * 1000 }),
    });
    const chargeId = await ctx.db.insert("gatewayCharges", {
      tenantId, profileId: touristId, subject: { kind: "restaurantOrder", id }, business: { kind: "restaurant", id: kubo },
      method: n % 2 ? "gcash" : "maya", charged: itemsTotal + bookingFee, creditApplied: 0, businessShare: itemsTotal, kadaoFee: bookingFee,
      status: status === "served" ? "released" : "held", refunded: 0, reference: `DEMO-R-HIST${n}`,
    });
    await ctx.db.patch("restaurantOrders", id, { chargeId });
  }
  // Served on each of the last six days (two on some days), and a new paid order for later today.
  for (const [n, days] of [[1, 1], [2, 1], [3, 2], [4, 3], [5, 4], [6, 4], [7, 5], [8, 6]] as const) {
    await order(n, now - days * DAY_MS, "served", n % 3 ? "dine_in" : "pickup");
  }
  await order(9, now + 3 * 60 * 60 * 1000, "requested", "pickup");
  await ctx.db.insert("restaurantEvents", {
    tenantId, restaurantId: kubo, touristId, date: localDate(now + 14 * DAY_MS), time: "18:00", guests: 25,
    occasion: "Family reunion", message: "Seafood set menu for 25, with a cake table if possible.", status: "requested",
  });

  async function stay(fromDays: number, nights: number, status: "confirmed" | "requested", charge: "released" | "held" | null) {
    const checkIn = localDate(now + fromDays * DAY_MS);
    const checkOut = localDate(now + (fromDays + nights) * DAY_MS);
    const stayPrice = stayQuote(patar, patarRoom, checkIn, checkOut);
    const quote = quoteStayTotal({ stayTotal: stayPrice.total, nights, depositPercent: patar.depositPercent ?? 30, bookingFee });
    const id = await ctx.db.insert("resortBookings", {
      tenantId, resortId: patar._id, roomId: patarRoom._id, touristId, checkIn, checkOut, guests: 2, stayPrice, status, pickupBookingId: null, stayQuote: quote,
      ...(charge === "released" ? { completedAt: now + (fromDays + nights) * DAY_MS } : {}),
    });
    if (charge) {
      const chargeId = await ctx.db.insert("gatewayCharges", {
        tenantId, profileId: touristId, subject: { kind: "stay", id }, business: { kind: "resort", id: patar._id },
        method: "gcash", charged: quote.dueNow, creditApplied: 0, businessShare: quote.deposit, kadaoFee: bookingFee,
        status: charge, refunded: 0, reference: `DEMO-STAY-${checkIn}`,
      });
      await ctx.db.patch("resortBookings", id, { chargeId });
    }
    return id;
  }
  // Stays completed this week, a guest staying tonight, and a request waiting for an answer.
  await stay(-7, 2, "confirmed", "released");
  await stay(-5, 1, "confirmed", "released");
  await stay(-3, 2, "confirmed", "released");
  await stay(-1, 2, "confirmed", "held");
  await stay(10, 2, "requested", null);
  // A paid stay the guest asked to cancel: waits in the admin's Refunds → Stay deposits (Q22).
  const refundStay = await stay(8, 2, "confirmed", "held");
  await ctx.db.insert("stayRefundRequests", {
    tenantId, stayId: refundStay, resortId: patar._id, touristId, status: "requested",
    reason: "Our flight to Manila was moved, so we cannot reach Bolinao on these dates.",
  });
  await ctx.db.insert("resortBookings", {
    tenantId, resortId: patar._id, roomId: null, touristId, checkIn: localDate(now + 20 * DAY_MS), checkOut: localDate(now + 22 * DAY_MS),
    message: "Do you allow small pets in the cottages?", status: "inquiry", pickupBookingId: null,
  });
}

export const touristShowcase = internalMutation({
  args: {},
  handler: async (ctx) => {
    const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
    if (!local && env.DEMO_MODE !== "true") throw new Error("Demo deployments only (DEMO_MODE=true).");
    return await seedTouristShowcase(ctx);
  },
});

/**
 * Demo only: a live scene for the tourist's Live map, fresh for a few minutes. An accepted ride with
 * driver01 (pickup at the terminal, Patar as destination) with live driver and passenger
 * positions, and a Kubo sa Dagat delivery out with a rider sharing GPS. Run again for fresh points.
 */
export const liveShowcase = internalMutation({
  args: {},
  handler: async (ctx) => {
    const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
    if (!local && env.DEMO_MODE !== "true") throw new Error("Demo deployments only (DEMO_MODE=true).");
    const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", BOLINAO_PILOT.id)).unique())!;
    const tenantId = tenant._id;
    const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    const driverProfile = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique())!;
    const driver = (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", driverProfile._id)).unique())!;
    const now = Date.now();
    const terminalPin = { lat: 16.3897, lng: 119.8935 };
    const patarPin = { lat: 16.3352, lng: 119.7957 };

    let bookingId = (await ctx.db.query("bookings").withIndex("by_tripCode", (q) => q.eq("tripCode", "LIVE-DEMO")).first())?._id;
    if (!bookingId) {
      const terminal = (await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).first())!;
      const today = localDate(now);
      const settings = await settingsInForce(ctx, tenant, today);
      const q = quoteRide(await fareTableFor(ctx, tenantId, today), "patar", settings.config);
      bookingId = await ctx.db.insert("bookings", {
        tenantId, touristId: tourist._id, terminalId: terminal._id, kind: "ride", status: "accepted", pickup: terminal.name,
        destinationSlug: "patar", dropoffName: "Patar Beach", tourId: null, driverId: driver._id, tripCode: "LIVE-DEMO",
        pickupLocation: terminalPin, dropoffLocation: patarPin,
        quote: { fare: q.fare, bookingFee: q.bookingFee, deposit: q.deposit, total: q.total, driverShare: q.split.driver,
          platformShare: q.split.platform, fareTableVersion: q.fareTableVersion, settingsVersion: settings.version },
      });
      await ctx.db.insert("payments", { tenantId, bookingId, profileId: tourist._id, method: "gcash", amount: q.bookingFee, creditApplied: 0, reference: "DEMO-GCASH-LIVE", status: "paid" });
    } else {
      await ctx.db.patch("bookings", bookingId, { status: "accepted", driverId: driver._id });
    }
    // Driver about 1.5 km from the terminal, passenger at the terminal.
    const driverPoint = { lat: 16.3805, lng: 119.8812 };
    const livePoint = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).unique();
    if (livePoint) await ctx.db.patch("liveTripLocations", livePoint._id, { ...driverPoint, driverId: driver._id, updatedAt: now });
    else await ctx.db.insert("liveTripLocations", { bookingId, driverId: driver._id, ...driverPoint, updatedAt: now });
    const passenger = await ctx.db.query("liveTouristLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).unique();
    if (passenger) await ctx.db.patch("liveTouristLocations", passenger._id, { ...terminalPin, updatedAt: now });
    else await ctx.db.insert("liveTouristLocations", { bookingId, profileId: tourist._id, ...terminalPin, updatedAt: now });

    // A delivery on its way from Kubo sa Dagat with its rider sharing GPS.
    const kubo = (await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).take(20)).find((r) => r.name === "Kubo sa Dagat")!;
    const rider = (await ctx.db.query("restaurantRiders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", kubo._id)).first())!;
    const riderPoint = { lat: 16.3601, lng: 119.8452, at: now };
    const deliveryPin = { lat: 16.35603, lng: 119.81321 };
    const existing = (await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", tourist._id)).take(50)).find((o) => o.code === "R-LIVE01");
    if (existing) {
      await ctx.db.patch("restaurantOrders", existing._id, { status: "out_for_delivery", riderId: rider._id, deliveryPin });
      await setDemoRiderPoint(ctx, existing._id, riderPoint);
    } else {
      const dish = (await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", kubo._id)).take(20)).find((d) => d.name === "Inihaw na pusit")!;
      const fee = pesos(10);
      const deliveryFee = kubo.deliveryFee ?? 0;
      const visit = now + 30 * 60 * 1000;
      const m = new Date(visit + 8 * 60 * 60 * 1000);
      const orderId = await ctx.db.insert("restaurantOrders", {
        tenantId, restaurantId: kubo._id, touristId: tourist._id, date: localDate(visit),
        time: `${String(m.getUTCHours()).padStart(2, "0")}:${String(m.getUTCMinutes()).padStart(2, "0")}`, pax: 1, note: "",
        items: [{ menuItemId: dish._id, name: dish.name, price: dish.price, qty: 1 }],
        quote: { itemsTotal: dish.price, deliveryFee, bookingFee: fee, total: dish.price + deliveryFee + fee },
        fulfillment: "delivery", deliveryAddress: "Puerto del Sol Resort, Patar", deliveryPin, status: "out_for_delivery", code: "R-LIVE01",
        riderId: rider._id, riderToken: "0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b",
        phaseAt: { confirmed: now - 40 * 60_000, preparing: now - 30 * 60_000, cooking: now - 20 * 60_000, ready: now - 8 * 60_000, out_for_delivery: now - 5 * 60_000 },
      });
      await setDemoRiderPoint(ctx, orderId, riderPoint);
      const chargeId = await ctx.db.insert("gatewayCharges", {
        tenantId, profileId: tourist._id, subject: { kind: "restaurantOrder", id: orderId }, business: { kind: "restaurant", id: kubo._id },
        method: "gcash", charged: dish.price + deliveryFee + fee, creditApplied: 0, businessShare: dish.price + deliveryFee, kadaoFee: fee,
        status: "held", refunded: 0, reference: "DEMO-GCASH-R-LIVE01",
      });
      await ctx.db.patch("restaurantOrders", orderId, { chargeId });
    }
    return { bookingId };
  },
});

/** Seeded staff demo accounts (one role each). */
const STAFF_PROFILES = [
  { username: "dispatcher", name: "Demo Dispatcher", role: "toda_dispatcher" },
  { username: "admin", name: "Demo Admin", role: "admin" },
  { username: "superadmin", name: "Demo Super Admin", role: "super_admin" },
  { username: "lgu", name: "Demo LGU Viewer", role: "lgu_viewer" },
] as const;

/**
 * Add staff demo profiles that a newer seed has but the deployment's data does not (for example
 * `superadmin`), without wiping anything. Then run `seed:demoAccounts` for their sign-ins.
 * Demo deployments only.
 */
export const addMissingStaffProfiles = internalMutation({
  args: {},
  handler: async (ctx) => {
    const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
    if (!local && env.DEMO_MODE !== "true") throw new Error("Demo deployments only (DEMO_MODE=true).");
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", "bolinao")).unique();
    if (!tenant) throw new Error("No demo tenant: run seed:run first.");
    const added: string[] = [];
    for (const s of STAFF_PROFILES) {
      const existing = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", s.username)).unique();
      if (existing) continue;
      await ctx.db.insert("profiles", { tenantId: tenant._id, userId: null, username: s.username, name: s.name, phone: null, roles: [s.role], activeRole: s.role, suspended: false });
      added.push(s.username);
    }
    return { added };
  },
});

/** Add dashboard examples to a local demo without resetting it or invoking safety suspensions. */
export const adminExamples = internalMutation({
  args: {},
  returns: v.object({ inserted: v.boolean() }),
  handler: async (ctx) => {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL)) {
      throw new Error("Admin examples are available on local development deployments only.");
    }
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", BOLINAO_PILOT.id)).unique();
    const tourist = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
    if (!tenant || !tourist || tourist.tenantId !== tenant._id) throw new Error("Seed the Bolinao demo first.");
    const marker = "BLN-DEV-ADMIN-01";
    const existing = await ctx.db.query("bookings").withIndex("by_tripCode", (q) => q.eq("tripCode", marker)).first();
    if (existing) return { inserted: false };

    const terminal = await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).first();
    const approved = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(7);
    const [first, second] = approved;
    if (!terminal || !first || !second) throw new Error("The examples need a terminal and at least two approved demo drivers.");

    const sampleReports = [
      { driverId: second._id, category: "Reported Accident", serious: true, text: "Location: Cape Bolinao. Local demo example." },
      { driverId: first._id, category: "overcharging", serious: false, text: "Guest reported a fare above the posted price. Local demo example." },
    ];
    for (const report of sampleReports.reverse()) {
      await ctx.db.insert("reports", { tenantId: tenant._id, bookingId: null, reporterId: tourist._id, photoIds: [], status: "open", ...report });
    }

    for (let index = 0; index < 7; index++) {
      const tripCode = index === 0 ? marker : `BLN-DEV-ADMIN-0${index + 1}`;
      const bookingId = await ctx.db.insert("bookings", {
        tenantId: tenant._id, touristId: tourist._id, terminalId: terminal._id,
        kind: "ride", status: "completed", pickup: terminal.name, destinationSlug: "patar", tourId: null, driverId: first._id,
        quote: { fare: pesos(50), bookingFee: pesos(10), deposit: 0, total: pesos(60), driverShare: pesos(55), platformShare: pesos(5), fareTableVersion: 1, settingsVersion: 1 },
        tripCode,
      });
      // A completed booking always had its fee paid (the sales report counts it).
      await ctx.db.insert("payments", { tenantId: tenant._id, bookingId, profileId: tourist._id, method: "gcash", amount: pesos(10), creditApplied: 0, reference: `DEMO-GCASH-${tripCode}`, status: "paid" });
    }

    const queue = await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) => q.eq("terminalId", terminal._id).eq("rotation", "ride")).unique();
    if (queue?.line.length === 0) {
      const today = localDate(Date.now());
      for (const driver of approved) {
        if (!await activeBookingForDriver(ctx, driver._id) && !await openOfferForDriver(ctx, driver._id)) {
          await joinLines(ctx, terminal._id, driver._id, today);
        }
      }
    }
    return { inserted: true };
  },
});

export const run = internalMutation({
  args: { force: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("tenants")
      .withIndex("by_slug", (q) => q.eq("slug", BOLINAO_PILOT.id))
      .unique();
    if (existing && !args.force) return { seeded: false, reason: "already seeded" };
    if (existing) await wipeAll(ctx);
    return await seedDemo(ctx);
  },
});

// Coordinates are approximate (demo). Ratings and review counts are sample values.
type Spot = {
  slug: string; name: string; fare: number; tagline: string; description: string;
  category: "beach" | "falls" | "landmark" | "cave" | "town"; rating: number; reviewCount: number;
  entryFee: number | null; openHours: string; featured: boolean; lat: number; lng: number;
};
const DEMO_SPOTS: Spot[] = [
  { slug: "patar", name: "Patar Beach", fare: 50, tagline: "Golden sand and sunsets", category: "beach", rating: 4.8, reviewCount: 1200, entryFee: 20, openHours: "5:00 AM - 7:00 PM", featured: true, lat: 16.3352, lng: 119.7957,
    description: "A long stretch of fine golden sand on Bolinao's west coast, known for calm mornings and wide sunsets over the South China Sea." },
  { slug: "lighthouse", name: "Cape Bolinao Lighthouse", fare: 60, tagline: "Historic landmark view", category: "landmark", rating: 4.9, reviewCount: 860, entryFee: null, openHours: "6:00 AM - 6:00 PM", featured: true, lat: 16.3339, lng: 119.7836,
    description: "One of the tallest lighthouses in the Philippines, built in 1905, with sweeping views of Patar and the coastline." },
  { slug: "falls", name: "Bolinao Falls", fare: 80, tagline: "Turquoise fresh waters", category: "falls", rating: 4.7, reviewCount: 940, entryFee: 30, openHours: "7:00 AM - 5:00 PM", featured: true, lat: 16.3079, lng: 119.8573,
    description: "A series of falls with clear turquoise pools inland from the coast, best visited in the morning." },
  { slug: "enchanted-cave", name: "Enchanted Cave", fare: 50, tagline: "Swim in a cave pool", category: "cave", rating: 4.6, reviewCount: 710, entryFee: 150, openHours: "7:00 AM - 6:00 PM", featured: false, lat: 16.3432, lng: 119.7905,
    description: "A limestone cave with a natural spring-fed pool you can swim in." },
  { slug: "st-james", name: "St. James the Great Parish", fare: 30, tagline: "Centuries-old stone church", category: "landmark", rating: 4.7, reviewCount: 420, entryFee: null, openHours: "6:00 AM - 7:00 PM", featured: false, lat: 16.3881, lng: 119.8943,
    description: "A Spanish-era stone church in the town proper, one of the oldest in Pangasinan." },
  { slug: "poblacion", name: "Bolinao Town Proper", fare: 30, tagline: "Market, food and tricycles", category: "town", rating: 4.4, reviewCount: 300, entryFee: null, openHours: "Open all day", featured: false, lat: 16.3885, lng: 119.8936,
    description: "The town center with the public market, food stalls and the tricycle stand." },
];
const BOLINAO_DEMO_SPOTS = DEMO_SPOTS.map((spot) => ({ ...spot, ...destinationCoordinates(BOLINAO_PILOT.id, spot) }));

/**
 * Add the Bolinao destinations (spots) to a fresh production tenant, with no demo ratings or fares.
 * Rides are priced from the Ride Rates card (private charters, 2026-12-07), so no fare table is made.
 */
export const initialBolinaoDestinations = internalMutation({
  args: {},
  returns: v.object({ destinationsAdded: v.number() }),
  handler: async (ctx) => {
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", BOLINAO_PILOT.id)).unique();
    if (!tenant) throw new Error("Initialize the Bolinao catalog first.");
    let destinationsAdded = 0;
    for (const spot of BOLINAO_DEMO_SPOTS) {
      const destination = await ctx.db.query("destinations")
        .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id).eq("slug", spot.slug)).unique();
      if (destination) continue;
      await ctx.db.insert("destinations", {
        tenantId: tenant._id, slug: spot.slug, name: spot.name, tagline: spot.tagline, description: spot.description,
        category: spot.category, photoKey: spot.slug, rating: 0, reviewCount: 0, entryFee: null,
        openHours: "Confirm hours locally", featured: false, lat: spot.lat, lng: spot.lng,
      });
      destinationsAdded++;
    }
    return { destinationsAdded };
  },
});

/** Insert the Bolinao demo tenant. Expects an empty database (see wipeAll). */
export async function seedDemo(ctx: MutationCtx) {
    const tenantId = await ctx.db.insert("tenants", {
      slug: BOLINAO_PILOT.id,
      name: BOLINAO_PILOT.name,
      timezone: BOLINAO_PILOT.timezone,
      emergencyNumbers: [
        { label: "National emergency", number: "911", verified: true },
        { label: "MDRRMO Bolinao", number: "TO VERIFY", verified: false },
        { label: "PNP Bolinao", number: "TO VERIFY", verified: false },
        { label: "Rural Health Unit", number: "TO VERIFY", verified: false },
      ],
    });

    const { id: _id, name: _name, timezone: _tz, ...pilotSettings } = BOLINAO_PILOT;
    await ctx.db.insert("settingsVersions", {
      tenantId,
      version: 1,
      effectiveFrom: "2026-01-01",
      approvalRef: "DEMO-EXAMPLE",
      settings: pilotSettings,
    });

    for (const { fare: _fare, ...spot } of BOLINAO_DEMO_SPOTS) await ctx.db.insert("destinations", { tenantId, photoKey: spot.slug, ...spot });
    const destinations = BOLINAO_DEMO_SPOTS.map((s) => [s.slug, s.name, s.fare] as const);
    await ctx.db.insert("fareTables", {
      tenantId,
      version: 1,
      effectiveFrom: "2026-01-01",
      lguApprovalRef: "DEMO-EXAMPLE",
      entries: destinations.map(([destinationSlug, destinationName, fare]) => ({ destinationSlug, destinationName, fare: pesos(fare) })),
    });

    const terminalId = await ctx.db.insert("terminals", { tenantId, name: "Bolinao town center", code: "BLN-T1" });

    // Demo accounts: sign in with these usernames and DEMO_PASSWORD (see docs/demo).
    // Tourists and drivers get a made-up mobile number: rides need one so they can call each other.
    let demoPhones = 0;
    const profile = (username: string, name: string, roles: ("tourist" | "driver" | "guide" | "toda_dispatcher" | "admin" | "super_admin" | "lgu_viewer" | "resort" | "restaurant")[]) =>
      ctx.db.insert("profiles", {
        tenantId, userId: null, username, name, roles, activeRole: roles[0]!, suspended: false,
        phone: roles[0] === "tourist" || roles[0] === "driver" ? `0917000${String(++demoPhones).padStart(4, "0")}` : null,
      });

    const touristId = await profile("tourist", "Marc", ["tourist"]);
    for (const s of STAFF_PROFILES) await profile(s.username, s.name, [s.role]);

    const driverIds = [];
    for (let i = 1; i <= 15; i++) {
      const no = String(i).padStart(2, "0");
      const profileId = await profile(`driver${no}`, DRIVER_NAMES[i - 1] ?? `Driver ${no}`, ["driver"]);
      driverIds.push(
        await ctx.db.insert("drivers", {
          tenantId,
          profileId,
          licenseNo: `N01-26-${String(100 + i).padStart(6, "0")}`,
          plate: `BLN ${1000 + i}`,
          vehicle: "tricycle",
          vehicleDescription: ["Blue", "Red", "Green", "Yellow"][i % 4] + " Tricycle",
          rating: Math.round((4.5 + (i % 5) / 10) * 10) / 10,
          ratingCount: 20 + i * 3,
          tripCount: 80 + i * 23,
          yearsActive: 1 + (i % 7),
          status: "approved",
          hasSmartphone: i % 5 !== 0, // every 5th driver uses assisted mode
          ...(i === 1 ? { demoPortrait: true } : {}),
        }),
      );
    }

    // One new applicant waiting for admin approval (D-10).
    const applicant = await profile("driver16", "Paolo Lim", ["driver"]);
    await ctx.db.insert("drivers", {
      tenantId, profileId: applicant, licenseNo: "N01-26-000116", plate: "BLN 1016", vehicle: "tricycle",
      vehicleDescription: "White Tricycle", rating: 0, ratingCount: 0, tripCount: 0, yearsActive: 2, status: "pending", hasSmartphone: true,
    });

    for (const rotation of ["ride", "tour"] as const) {
      await ctx.db.insert("queues", { tenantId, terminalId, rotation, line: [], skipsUsed: {}, skipsDate: "" });
    }

    const tourRows: [string, string | null, number, string[], number][] = [
      ["The Complete Bolinao Experience", "Most Popular", 8, ["st-james", "lighthouse", "patar", "enchanted-cave", "falls"], 1500],
      ["Sunset & Sand Coastal Trail", "Chill Vibes", 4, ["patar", "lighthouse", "enchanted-cave"], 800],
      ["Town & Heritage", null, 3, ["poblacion", "st-james"], 500],
    ];
    for (const [name, tag, durationHours, stops, price] of tourRows) {
      await ctx.db.insert("tours", { tenantId, name, tag, durationHours, stops, price: pesos(price), cutoffTime: pilotSettings.tours.cutoffTime, returnFee: pesos(50) });
    }

    await ctx.db.insert("notifications", { tenantId, profileId: touristId, type: "system", title: "Welcome to Kadao", body: "Book a private tricycle at Kadao's set price. Pay online before the ride; the driver takes no other passengers.", bookingId: null, read: false });
    await ctx.db.insert("notifications", { tenantId, profileId: touristId, type: "system", title: "Safety update", body: "Every driver is verified by Kadao (license and vehicle papers) before they receive bookings.", bookingId: null, read: false });

    // Every listing has an owner account, so requests and inquiries always reach someone.
    const resortOwners = [
      await profile("resort", "Demo Resort Owner", ["resort"]),
      await profile("resort2", "Lighthouse View Inn Owner", ["resort"]),
      await profile("resort3", "Falls Garden Rooms Owner", ["resort"]),
      await profile("resort4", "Cove Homestay Owner", ["resort"]),
    ];
    const resortRows = [
      { name: "Patar Seaside Cottages", demoMedia: "patar-cottages" as const, rating: 4.6, zone: "patar", permit: { status: "on_file" as const, expiresOn: "2027-12-31" },
        description: "Beachfront cottages on Patar's white sand, a short walk from the lighthouse road." },
      { name: "Lighthouse View Inn", demoMedia: "lighthouse-inn" as const, stayType: "hotel" as const, rating: 4.3, zone: "lighthouse", permit: { status: "on_file" as const, expiresOn: "2027-06-30" },
        description: "Simple rooms on the hill with a view of the Cape Bolinao lighthouse." },
      { name: "Falls Garden Rooms", demoMedia: "falls-garden" as const, rating: 4.8, zone: "falls", permit: { status: "in_process" as const, expiresOn: null },
        description: "Garden rooms near Bolinao Falls. Business permit in process." },
      { name: "Cove Homestay", demoMedia: "cove-homestay" as const, stayType: "transient" as const, rating: 4.1, zone: "enchanted-cave", permit: null,
        description: "Family-run homestay near the Enchanted Cave. No permit on file." },
    ];
    for (const [i, r] of resortRows.entries()) {
      const resortId = await ctx.db.insert("resorts", {
        tenantId,
        ownerId: resortOwners[i]!,
        name: r.name,
        stayType: r.stayType ?? "resort",
        demoMedia: r.demoMedia,
        description: r.description,
        fareDestinationSlug: r.zone,
        rating: r.rating,
        ratingCount: 10 + i * 7,
        permit: r.permit,
      });
      await ctx.db.insert("rooms", { tenantId, resortId, name: "Standard room", nightlyRate: pesos(1500 + i * 500), capacity: 2 });
      await ctx.db.insert("rooms", { tenantId, resortId, name: "Family room", nightlyRate: pesos(2800 + i * 500), capacity: 5 });
    }

    // P2-01/P2-02: local guides. Two verified (one offers the photographer add-on and a full-day
    // package, one hourly only), one applicant waiting for the admin to check the certificate.
    const today = localDate(Date.now());
    const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    const guideRows = [
      {
        username: "guide01", name: "Lorna Castro", status: "approved" as const, cert: { number: "BOL-G2026-011", expiresOn: "2027-12-31" },
        bio: "Born in Bolinao. Patar, the lighthouse and the caves, with time for photos at each stop. Also helps with your photos.",
        specialties: ["Beaches and caves", "Photography", "Family groups"], rates: { hourly: pesos(400), photoAddOn: pesos(250), fullDayPackage: pesos(2500) }, rating: 4.9, ratingCount: 18, days: 21,
      },
      {
        username: "guide02", name: "Ramil Santos", status: "approved" as const, cert: { number: "BOL-G2026-024", expiresOn: "2027-06-30" },
        bio: "Town history and food: the old church, the market and the best lunch spots away from the crowds.",
        specialties: ["Heritage walks", "Food"], rates: { hourly: pesos(350), photoAddOn: null, fullDayPackage: null }, rating: 4.7, ratingCount: 9, days: 14,
      },
      {
        username: "guide03", name: "Ivy Mercado", status: "pending" as const, cert: { number: "BOL-G2026-031", expiresOn: "2027-09-30" },
        bio: "Falls and countryside trails. New on Kadao.", specialties: ["Falls", "Hiking"], rates: { hourly: pesos(380), photoAddOn: null, fullDayPackage: pesos(2200) }, rating: 0, ratingCount: 0, days: 0,
      },
    ];
    for (const r of guideRows) {
      const profileId = await profile(r.username, r.name, ["guide"]);
      const guideId = await ctx.db.insert("guides", {
        tenantId, profileId, bio: r.bio, specialties: r.specialties, certificate: r.cert, status: r.status, rates: r.rates,
        visible: true, rating: r.rating, ratingCount: r.ratingCount, toursServed: r.ratingCount,
      });
      // Every day open for guide01; weekends only for guide02.
      for (let i = 1; i <= r.days; i++) {
        const date = day(i);
        const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
        if (r.username === "guide02" && weekday !== 0 && weekday !== 6) continue;
        await ctx.db.insert("guideDays", { tenantId, guideId, date });
      }
    }

    // P2-12 restaurants: two listed (one with the demo owner login `restaurant`) and one waiting for approval.
    // Menus and prices are sample values for the demo.
    const restaurantOwner = await profile("restaurant", "Demo Restaurant Owner", ["restaurant"]);
    const venueOwner = await profile("venue", "Demo Event Venue Owner", ["restaurant"]);
    type Dish = [name: string, category: string, pesos: number, serves: number | null, description: string];
    type Services = { preorders: boolean; dineIn: boolean; pickup: boolean; delivery: boolean; deliveryFee?: number; deliveryArea?: string; eventCapacity?: number; eventDetails?: string };
    const restaurants: { owner: typeof restaurantOwner | null; status: "approved" | "pending"; name: string; cuisine: string; address: string; openingHours: string; hours?: { open: string; close: string; closedDays: number[] }; description: string; services: Services; dishes: Dish[] }[] = [
      {
        owner: restaurantOwner, status: "approved", name: "Kubo sa Dagat", cuisine: "Filipino seafood", address: "Patar Road, near Patar Beach",
        openingHours: "10:00 AM - 9:00 PM daily", description: "Bamboo huts by the beach serving grilled seafood and Pangasinan favourites. Sample demo listing.",
        services: { preorders: true, dineIn: true, pickup: true, delivery: true, deliveryFee: 50, deliveryArea: "Patar and the Poblacion (resorts along Patar Road included)", eventCapacity: 40, eventDetails: "Beachfront hut for birthdays and reunions, up to 40 guests. Boodle sets on request." },
        dishes: [
          ["Grilled bangus", "Seafood", 280, 1, "Bolinao milkfish grilled with tomato and onion."],
          ["Sinigang na hipon", "Seafood", 420, 3, "Shrimp in sour tamarind soup with vegetables."],
          ["Inihaw na pusit", "Seafood", 350, 2, "Grilled squid with soy-calamansi dip."],
          ["Pinakbet", "Mains", 220, 2, "Mixed vegetables with bagoong."],
          ["Garlic rice", "Rice and noodles", 60, 1, ""],
          ["Boodle set for 4", "Sets", 1650, 4, "Grilled fish, squid, shrimp, pork, vegetables and rice on banana leaves."],
          ["Buko juice", "Drinks", 80, 1, "Fresh young coconut."],
          ["Halo-halo", "Desserts", 150, 1, "Shaved ice with sweet beans, fruit and leche flan."],
        ],
      },
      {
        owner: null, status: "approved", name: "Lighthouse Grill", cuisine: "Grill and pancit", address: "Cape Bolinao road, Barangay Patar",
        openingHours: "11:00 AM - 8:00 PM, closed Mondays", hours: { open: "11:00", close: "20:00", closedDays: [1] }, description: "Grilled meats and noodles on the way to the lighthouse. Sample demo listing.",
        services: { preorders: true, dineIn: true, pickup: true, delivery: false },
        dishes: [
          ["Pork barbecue (3 sticks)", "Mains", 150, 1, ""],
          ["Chicken inasal", "Mains", 190, 1, "With garlic rice."],
          ["Pancit canton", "Rice and noodles", 240, 3, ""],
          ["Iced tea pitcher", "Drinks", 120, 4, ""],
        ],
      },
      {
        owner: null, status: "pending", name: "Lola's Carinderia", cuisine: "Home cooking", address: "Poblacion, near the public market",
        openingHours: "6:00 AM - 2:00 PM", description: "Waiting for the admin's review. Sample demo listing.",
        services: { preorders: false, dineIn: true, pickup: false, delivery: false },
        dishes: [["Tapsilog", "Mains", 110, 1, ""]],
      },
      {
        owner: venueOwner, status: "approved", name: "Bolinao Bay Pavilion", cuisine: "Events and catering", address: "Germinal Road, Poblacion",
        openingHours: "Events by booking, 9:00 AM - 10:00 PM", description: "Function hall by the bay for weddings, debuts and company outings. Catering trays for pickup. Sample demo listing.",
        services: { preorders: true, dineIn: false, pickup: true, delivery: false, eventCapacity: 120, eventDetails: "Air-conditioned hall for up to 120 guests, sound system and tables included. Packages are quoted per head." },
        dishes: [
          ["Pancit bihon tray", "Sets", 900, 10, "Party tray, good for 10."],
          ["Lumpiang shanghai tray", "Sets", 750, 10, "50 pieces with sweet chili sauce."],
          ["Leche flan tray", "Desserts", 600, 10, ""],
        ],
      },
    ];
    const restaurantIds: Id<"restaurants">[] = [];
    const dishIds: Id<"menuItems">[][] = [];
    for (const r of restaurants) {
      const sv = r.services;
      const restaurantId = await ctx.db.insert("restaurants", {
        tenantId, ownerId: r.owner, name: r.name, description: r.description, cuisine: r.cuisine, address: r.address,
        openingHours: r.openingHours, ...(r.hours ? { hours: r.hours } : {}), phone: null, status: r.status, acceptsPreorders: r.status === "approved" && sv.preorders,
        fulfillment: { dineIn: sv.dineIn, pickup: sv.pickup, delivery: sv.delivery },
        deliveryFee: pesos(sv.deliveryFee ?? 0), deliveryArea: sv.deliveryArea ?? "",
        acceptsEvents: sv.eventCapacity !== undefined, eventCapacity: sv.eventCapacity ?? 0, eventDetails: sv.eventDetails ?? "",
        ...demoPhoto(RESTAURANT_PHOTOS, r.name),
        // G-06: demo partners are Verified (a permit on file for a year) so they take online orders.
        ...(r.status === "approved" && r.owner ? { permit: { kind: "business_permit" as const, expiresOn: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10) } } : {}),
      });
      restaurantIds.push(restaurantId);
      const ids: Id<"menuItems">[] = [];
      for (const [name, category, price, serves, description] of r.dishes) {
        ids.push(await ctx.db.insert("menuItems", { tenantId, restaurantId, name, description, category, price: pesos(price), serves, available: true, ...demoPhoto(DISH_PHOTOS, name) }));
      }
      dishIds.push(ids);
    }

    // Kubo sa Dagat delivers with its own riders (sample names and plates for the demo).
    for (const [name, phone, plate, vehicle] of [
      ["Jun Dela Cruz", "09171234567", "AB 1234", "Red Honda TMX motorcycle"],
      ["Rhea Soriano", "09181234567", "CD 5678", "Blue Yamaha Mio scooter"],
    ] as const) {
      await ctx.db.insert("restaurantRiders", { tenantId, restaurantId: restaurantIds[0]!, name, phone, plate, vehicle, active: true });
    }

    // Example history for the demo tourist: a served pickup order (paid through the mock gateway)
    // and an event inquiry waiting for the venue's answer.
    const kubo = restaurantIds[0]!;
    const [bangus, , , , garlicRice] = dishIds[0]!;
    const lastWeek = localDate(Date.now() - 7 * DAY_MS);
    const items = [
      { menuItemId: bangus!, name: "Grilled bangus", price: pesos(280), qty: 2 },
      { menuItemId: garlicRice!, name: "Garlic rice", price: pesos(60), qty: 2 },
    ];
    const itemsTotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const bookingFee = pesos(10);
    const orderId = await ctx.db.insert("restaurantOrders", {
      tenantId, restaurantId: kubo, touristId, date: lastWeek, time: "12:30", pax: 2, note: "", items,
      quote: { itemsTotal, deliveryFee: 0, bookingFee, total: itemsTotal + bookingFee }, fulfillment: "pickup",
      status: "served", code: "R-DEMO01",
    });
    const chargeId = await ctx.db.insert("gatewayCharges", {
      tenantId, profileId: touristId, subject: { kind: "restaurantOrder", id: orderId }, business: { kind: "restaurant", id: kubo },
      method: "gcash", charged: itemsTotal + bookingFee, creditApplied: 0, businessShare: itemsTotal, kadaoFee: bookingFee,
      status: "released", refunded: 0, reference: "DEMO-GCASH-R-DEMO01",
    });
    await ctx.db.patch("restaurantOrders", orderId, { chargeId });
    await ctx.db.insert("restaurantEvents", {
      tenantId, restaurantId: restaurantIds[3]!, touristId, date: localDate(Date.now() + 21 * DAY_MS), time: "17:00", guests: 60,
      occasion: "Family reunion", message: "Dinner buffet for about 60 people, with a small stage for the program.", status: "requested",
    });

    await adoptBlogPosts(ctx, tenantId);
    return { seeded: true, drivers: driverIds.length, resorts: resortRows.length, tours: tourRows.length, guides: guideRows.length };
}

/** The demo delivery's rider position (live map showcase). */
async function setDemoRiderPoint(ctx: MutationCtx, orderId: Id<"restaurantOrders">, point: { lat: number; lng: number; at: number }) {
  const row = await ctx.db.query("liveRiderLocations").withIndex("by_orderId", (q) => q.eq("orderId", orderId)).unique();
  if (row) await ctx.db.patch("liveRiderLocations", row._id, point);
  else await ctx.db.insert("liveRiderLocations", { orderId, ...point });
}

/**
 * Deletes the app's data as lib/tableRules.ts says: most tables now, the long logs in batches right after. Sign-ins, the
 * blog and the email limits stay (seedDemo gives the blog its new town).
 */
export async function wipeAll(ctx: MutationCtx) {
  let deleted = 0;
  for (const table of tablesFor("clear")) {
    for await (const doc of ctx.db.query(table)) {
      await ctx.db.delete(doc._id);
      deleted++;
    }
  }
  await ctx.scheduler.runAfter(0, internal.seed.wipeLogs, { before: Date.now() });
  return deleted;
}

const WIPE_BATCH = 500;

/** The long logs of the data that was just wiped; rows written since then stay. */
export const wipeLogs = internalMutation({
  args: { before: v.number() },
  returns: v.null(),
  handler: async (ctx, { before }) => {
    for (const table of tablesFor("clearLater")) {
      const rows = (await ctx.db.query(table).order("asc").take(WIPE_BATCH)).filter((row) => row._creationTime < before);
      for (const row of rows) await ctx.db.delete(row._id);
      if (rows.length === WIPE_BATCH) {
        await ctx.scheduler.runAfter(0, internal.seed.wipeLogs, { before });
        return null;
      }
    }
    return null;
  },
});

/** Blog posts outlive a reset: move them to the town that was just seeded. */
async function adoptBlogPosts(ctx: MutationCtx, tenantId: Id<"tenants">) {
  for await (const post of ctx.db.query("blogPosts")) {
    if (await ctx.db.get("tenants", post.tenantId)) continue;
    await ctx.db.patch("blogPosts", post._id, { tenantId, authorId: null });
  }
}

/** Dev only: delete the app data (see wipeAll). `npx convex run seed:wipe` */
export const wipe = internalMutation({
  args: {},
  handler: async (ctx) => ({ deleted: await wipeAll(ctx) }),
});

/** Usernames of every seeded profile (they double as demo login names). */
export const seededUsernames = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("profiles").take(500);
    // Sample guests (sales examples) never get a sign-in.
    return rows.filter((p) => p.userId === null && !p.clerkTokenIdentifier && !p.username.startsWith(SAMPLE_GUEST_PREFIX)).map((p) => p.username);
  },
});

export const linkProfile = internalMutation({
  args: { username: v.string(), userId: v.string() },
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) throw new Error(`Not a user id: ${args.userId}`);
    const p = await ctx.db
      .query("profiles")
      .withIndex("by_username", (q) => q.eq("username", args.username))
      .unique();
    if (p && p.userId === null && !p.clerkTokenIdentifier) await ctx.db.patch("profiles", p._id, { userId });
    return null;
  },
});

/**
 * Create a login (DEMO_PASSWORD) for every seeded profile and link it, so nobody else can
 * claim a seeded role username like "admin" by signing up first.
 *   npx convex run seed:demoAccounts
 */
export const demoAccounts = internalAction({
  args: { usernames: v.optional(v.array(v.string())) },
  handler: async (ctx, args): Promise<{ created: number; existing: number; conflicts: string[]; rateLimited: string[]; skipped: string[] }> => {
    const local = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$)/.test(env.CONVEX_CLOUD_URL);
    if (!local && env.DEMO_MODE !== "true") {
      throw new Error("Demo accounts are disabled on this deployment.");
    }
    const eligible = await ctx.runMutation(internal.seed.seededUsernames, {});
    const usernames = args.usernames?.filter((username) => eligible.includes(username)) ?? eligible;
    let created = 0;
    let existing = 0;
    const conflicts: string[] = [];
    // Sign-in attempts are rate-limited per account; those names are not conflicts, just "try again shortly".
    const rateLimited: string[] = [];
    // Privileged logins without DEMO_STAFF_PASSWORD on a hosted demo.
    const skipped: string[] = [];
    for (const username of usernames) {
      const password = demoPasswordFor(username, local);
      if (password === null) {
        skipped.push(username);
        continue;
      }
      const r = await ctx.runMutation(internal.auth.provisionUsernameAccount, { username, password });
      if (r.status === "complete") {
        created++;
      } else if (r.userError.error === "USERNAME_TAKEN") {
        // Only adopt an existing account if it really is the demo account (demo password works).
        const check = await ctx.runMutation(internal.auth.checkUsernameSignIn, { username, password });
        if (check.status !== "complete") {
          if (check.userError.error === "RATE_LIMITED") rateLimited.push(`${username} (retry in ${Math.ceil(check.userError.retryAfterMs / 1000)} s)`);
          else conflicts.push(username);
          continue;
        }
        existing++;
      } else {
        throw new Error(`Could not create demo account ${username}: ${r.userError.error}`);
      }
      const userId = await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username });
      if (userId) await ctx.runMutation(internal.seed.linkProfile, { username, userId });
    }
    return { created, existing, conflicts, rateLimited, skipped };
  },
});


/** Refresh the driver dashboard's example earnings and add two passenger reviews once. */
export const driverDashboardExamples = internalMutation({
  args: {},
  returns: v.object({ trips: v.number(), reviewsAdded: v.number() }),
  handler: async (ctx) => {
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
    if (!local && env.DEMO_MODE !== "true") throw new Error("Demo deployments only.");
    const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique();
    const tourist = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
    if (!profile || !tourist || profile.tenantId !== tourist.tenantId) throw new Error("Seed the Bolinao demo first.");
    const tenant = await ctx.db.get("tenants", profile.tenantId);
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).unique();
    const terminal = await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", profile.tenantId)).first();
    if (!tenant || tenant.slug !== BOLINAO_PILOT.id || driver?.status !== "approved" || !terminal) throw new Error("The Bolinao demo needs an approved driver and terminal.");

    const now = Date.now();
    const today = localDate(now);
    const table = await fareTableFor(ctx, tenant._id, today);
    const settings = await settingsInForce(ctx, tenant, today);
    const examples = [
      { slug: "patar", rating: 5, comment: "Safe driver and a smooth ride to Patar Beach." },
      { slug: "lighthouse", rating: 4, comment: "The tricycle was clean and pickup was right on time." },
    ];
    let added = 0;
    let reviewsAdded = 0;
    let ratingsTotal = 0;
    for (const [index, example] of examples.entries()) {
      const tripCode = `BLN-DEV-DRIVER-0${index + 1}`;
      const existing = await ctx.db.query("bookings").withIndex("by_tripCode", (q) => q.eq("tripCode", tripCode)).first();
      if (existing && (existing.tenantId !== tenant._id || existing.driverId !== driver._id || existing.status !== "completed")) {
        throw new Error("A demo booking code is already in use.");
      }
      const quote = quoteRide(table, example.slug, settings.config);
      const bookingId = existing?._id ?? await ctx.db.insert("bookings", {
        tenantId: tenant._id, touristId: tourist._id, terminalId: terminal._id, driverId: driver._id,
        kind: "ride", status: "completed", pickup: terminal.name, destinationSlug: example.slug, tourId: null, tripCode,
        quote: { fare: quote.fare, bookingFee: quote.bookingFee, deposit: quote.deposit, total: quote.total,
          driverShare: quote.split.driver, platformShare: quote.split.platform, fareTableVersion: table.version, settingsVersion: settings.version },
      });
      if (!existing) {
        added++;
        await ctx.db.insert("payments", { tenantId: tenant._id, bookingId, profileId: tourist._id, method: "gcash",
          amount: quote.bookingFee, creditApplied: 0, reference: `DEMO-GCASH-${tripCode}`, status: "paid" });
      }
      const clientEventId = `demo-driver-completed-${tripCode}`;
      const event = await ctx.db.query("tripEvents").withIndex("by_clientEventId", (q) => q.eq("clientEventId", clientEventId)).unique();
      if (event) await ctx.db.patch("tripEvents", event._id, { occurredAt: now });
      else await ctx.db.insert("tripEvents", { tenantId: tenant._id, bookingId, driverId: driver._id, clientEventId, type: "trip_ended", occurredAt: now, minutes: null });
      if (!await ctx.db.query("reviews").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).first()) {
        await ctx.db.insert("reviews", { tenantId: tenant._id, bookingId, driverId: driver._id, touristId: tourist._id, rating: example.rating, comment: example.comment });
        reviewsAdded++;
        ratingsTotal += example.rating;
      }
    }
    const count = driver.ratingCount ?? (driver.rating > 0 ? 1 : 0);
    if (added || reviewsAdded) await ctx.db.patch("drivers", driver._id, {
      tripCount: driver.tripCount + added,
      ...(reviewsAdded ? { rating: (driver.rating * count + ratingsTotal) / (count + reviewsAdded), ratingCount: count + reviewsAdded } : {}),
    });
    return { trips: examples.length, reviewsAdded };
  },
});


/** Refresh a small set of resort dashboard examples on the local demo. */
export const resortDashboardExamples = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL)) throw new Error("Local demo only.");
    const tourist = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
    const owner = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique();
    if (!tourist || !owner || tourist.tenantId !== owner.tenantId) throw new Error("Demo profiles missing.");
    const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", owner.tenantId).eq("ownerId", owner._id)).first();
    if (!resort) throw new Error("Demo resort missing.");
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(2);
    if (rooms.length < 2) throw new Error("Demo rooms missing.");
    const existing = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", tourist._id)).take(100);
    const now = Date.now();
    const day = (offset: number) => localDate(now + offset * DAY_MS);
    const examples = [
      { marker: "DEMO-OWNER-CONFIRMED", start: 0, end: 2, status: "confirmed" as const, room: rooms[0]! },
      { marker: "DEMO-OWNER-REQUESTED", start: 3, end: 5, status: "requested" as const, room: rooms[1]! },
    ];
    for (const example of examples) {
      const found = existing.find((b) => b.resortId === resort._id && b.message === example.marker);
      if (found) continue;
      const checkIn = day(example.start);
      const checkOut = day(example.end);
      await ctx.db.insert("resortBookings", {
        tenantId: owner.tenantId, resortId: resort._id, roomId: example.room._id, touristId: tourist._id,
        checkIn, checkOut, guests: 2, status: example.status, message: example.marker,
        pickupBookingId: null, stayPrice: stayQuote(resort, example.room, checkIn, checkOut),
      });
    }
    return { resortId: resort._id };
  },
});
