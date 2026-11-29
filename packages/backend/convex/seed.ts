import { BOLINAO_PILOT, pesos } from "@kadao/core";
import { v } from "convex/values";

import { api, components, internal } from "./_generated/api";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";

/**
 * Demo seed for the Bolinao tenant. All fares, fees and emergency numbers are EXAMPLES,
 * pending the TODA agreement and LGU approval. Run with:
 *   npx convex run seed:run
 */
const DRIVER_NAMES = [
  "Ricardo Del Mar", "Marco Santos", "Juan Dela Cruz", "Leo Ramos", "Ben Aquino", "Rico Villanueva", "Nestor Garcia",
  "Arnel Reyes", "Danilo Cruz", "Romeo Bautista", "Jun Mendoza", "Edwin Flores", "Ramon Castillo", "Boyet Navarro", "Toto Pascual",
];

export const DEMO_PASSWORD = "Bolinao-Demo-2026";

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

    const { queue, fees, tours } = BOLINAO_PILOT;
    await ctx.db.insert("settingsVersions", {
      tenantId,
      version: 1,
      effectiveFrom: "2026-01-01",
      approvalRef: "DEMO-EXAMPLE",
      settings: { queue, fees, tours },
    });

    // Coordinates are approximate (demo). Ratings and review counts are sample values.
    type Spot = {
      slug: string; name: string; fare: number; tagline: string; description: string;
      category: "beach" | "falls" | "landmark" | "cave" | "town"; rating: number; reviewCount: number;
      entryFee: number | null; openHours: string; featured: boolean; lat: number; lng: number;
    };
    const spots: Spot[] = [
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
      { slug: "poblacion", name: "Bolinao Town Proper", fare: 30, tagline: "Market, food and terminal", category: "town", rating: 4.4, reviewCount: 300, entryFee: null, openHours: "Open all day", featured: false, lat: 16.3885, lng: 119.8936,
        description: "The town center with the public market, food stalls and the TODA terminal." },
    ];
    for (const { fare: _fare, ...spot } of spots) await ctx.db.insert("destinations", { tenantId, photoKey: spot.slug, ...spot });
    const destinations = spots.map((s) => [s.slug, s.name, s.fare] as const);
    await ctx.db.insert("fareTables", {
      tenantId,
      version: 1,
      effectiveFrom: "2026-01-01",
      lguApprovalRef: "DEMO-EXAMPLE",
      entries: destinations.map(([destinationSlug, destinationName, fare]) => ({ destinationSlug, destinationName, fare: pesos(fare) })),
    });

    const terminalId = await ctx.db.insert("terminals", { tenantId, name: "Poblacion TODA Terminal", code: "BLN-T1" });

    // Demo accounts: sign in with these usernames and DEMO_PASSWORD (see docs/demo).
    const profile = (username: string, name: string, roles: ("tourist" | "driver" | "toda_dispatcher" | "admin" | "lgu_viewer" | "resort")[]) =>
      ctx.db.insert("profiles", { tenantId, userId: null, username, name, phone: null, roles, activeRole: roles[0]!, suspended: false });

    const touristId = await profile("tourist", "Marc", ["tourist"]);
    await profile("dispatcher", "Demo Dispatcher", ["toda_dispatcher"]);
    await profile("admin", "Demo Admin", ["admin"]);
    await profile("lgu", "Demo LGU Viewer", ["lgu_viewer"]);

    const driverIds = [];
    for (let i = 1; i <= 15; i++) {
      const no = String(i).padStart(2, "0");
      const profileId = await profile(`driver${no}`, DRIVER_NAMES[i - 1] ?? `Driver ${no}`, ["driver"]);
      driverIds.push(
        await ctx.db.insert("drivers", {
          tenantId,
          profileId,
          todaMemberNo: `TODA-${100 + i}`,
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
      tenantId, profileId: applicant, todaMemberNo: "TODA-116", plate: "BLN 1016", vehicle: "tricycle",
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
      await ctx.db.insert("tours", { tenantId, name, tag, durationHours, stops, price: pesos(price), cutoffTime: tours.cutoffTime, returnFee: pesos(50) });
    }

    await ctx.db.insert("notifications", { tenantId, profileId: touristId, type: "system", title: "Welcome to Kadao", body: "Book TODA rides at official rates. Pay the booking fee online and the fare in cash to your driver.", bookingId: null, read: false });
    await ctx.db.insert("notifications", { tenantId, profileId: touristId, type: "system", title: "Safety update", body: "All affiliated TODA drivers are verified by TODA and the admin before they receive bookings.", bookingId: null, read: false });

    // Every listing has an owner account, so requests and inquiries always reach someone.
    const resortOwners = [
      await profile("resort", "Demo Resort Owner", ["resort"]),
      await profile("resort2", "Lighthouse View Inn Owner", ["resort"]),
      await profile("resort3", "Falls Garden Rooms Owner", ["resort"]),
      await profile("resort4", "Cove Homestay Owner", ["resort"]),
    ];
    const resortRows = [
      { name: "Patar Seaside Cottages", rating: 4.6, zone: "patar", permit: { status: "on_file" as const, expiresOn: "2027-12-31" },
        description: "Beachfront cottages on Patar's white sand, a short walk from the lighthouse road." },
      { name: "Lighthouse View Inn", rating: 4.3, zone: "lighthouse", permit: { status: "on_file" as const, expiresOn: "2027-06-30" },
        description: "Simple rooms on the hill with a view of the Cape Bolinao lighthouse." },
      { name: "Falls Garden Rooms", rating: 4.8, zone: "falls", permit: { status: "in_process" as const, expiresOn: null },
        description: "Garden rooms near Bolinao Falls. Business permit in process." },
      { name: "Cove Homestay", rating: 4.1, zone: "enchanted-cave", permit: null,
        description: "Family-run homestay near the Enchanted Cave. No permit on file." },
    ];
    for (const [i, r] of resortRows.entries()) {
      const resortId = await ctx.db.insert("resorts", {
        tenantId,
        ownerId: resortOwners[i]!,
        name: r.name,
        description: r.description,
        fareDestinationSlug: r.zone,
        rating: r.rating,
        ratingCount: 10 + i * 7,
        permit: r.permit,
      });
      await ctx.db.insert("rooms", { tenantId, resortId, name: "Standard room", nightlyRate: pesos(1500 + i * 500), capacity: 2 });
      await ctx.db.insert("rooms", { tenantId, resortId, name: "Family room", nightlyRate: pesos(2800 + i * 500), capacity: 5 });
    }

    return { seeded: true, drivers: driverIds.length, resorts: resortRows.length, tours: tourRows.length };
}

const ALL_TABLES = [
  "payments", "notifications", "tenants", "settingsVersions", "destinations", "fareTables", "profiles", "drivers", "terminals", "queues",
  "bookings", "offers", "tripEvents", "tours", "resorts", "rooms", "resortBookings", "reviews", "reports",
  "ledgerEntries", "auditLog", "sosEvents",
] as const;

export async function wipeAll(ctx: MutationCtx) {
  let deleted = 0;
  for (const table of ALL_TABLES) {
    for await (const doc of ctx.db.query(table)) {
      await ctx.db.delete(doc._id);
      deleted++;
    }
  }
  return deleted;
}

/** Dev only: delete every app document (not auth accounts). `npx convex run seed:wipe` */
export const wipe = internalMutation({
  args: {},
  handler: async (ctx) => ({ deleted: await wipeAll(ctx) }),
});

/** Usernames of every seeded profile (they double as demo login names). */
export const seededUsernames = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("profiles").take(500);
    return rows.filter((p) => p.userId === null).map((p) => p.username);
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
    if (p && p.userId === null) await ctx.db.patch("profiles", p._id, { userId });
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
  handler: async (ctx, args): Promise<{ created: number; existing: number; conflicts: string[]; rateLimited: string[] }> => {
    const usernames: string[] = args.usernames ?? (await ctx.runMutation(internal.seed.seededUsernames, {}));
    let created = 0;
    let existing = 0;
    const conflicts: string[] = [];
    // Sign-in attempts are rate-limited per account; those names are not conflicts, just "try again shortly".
    const rateLimited: string[] = [];
    for (const username of usernames) {
      const r = await ctx.runMutation(api.auth.signUpWithUsernamePassword, { username, password: DEMO_PASSWORD });
      if (r.status === "complete") {
        created++;
      } else if (r.userError.error === "USERNAME_TAKEN") {
        // Only adopt an existing account if it really is the demo account (demo password works).
        const check = await ctx.runMutation(api.auth.signInWithUsernamePassword, { username, password: DEMO_PASSWORD });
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
    return { created, existing, conflicts, rateLimited };
  },
});
