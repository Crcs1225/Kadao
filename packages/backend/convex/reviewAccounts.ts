import { ConvexError, v } from "convex/values";

import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { tenantBySlug } from "./lib/tenant";
import { createUsernameAccount } from "./lib/usernameAccount";
import { partnerKind } from "./schema";

/**
 * Sign-ins for the app store reviewers, one per role (docs/roadmap/play-store.md, P-5). They live in a town of their
 * own, so nothing a reviewer does reaches a real customer, driver, business or admin, and nobody in Bolinao sees the
 * samples. There is no admin account: the review town has no staff. Staff only, from the command line:
 *   npx convex run reviewAccounts:setup '{"accounts":[{"role":"driver","password":"…"}]}'
 *   npx convex run reviewAccounts:suspend '{}'
 * Running setup again puts each account back: its password, role and sample listing. `alsoRoles` gives one account more
 * roles, to test switching between them on staging.
 */
export const REVIEW_TOWN = "store-review";
const reviewRole = v.union(v.literal("tourist"), partnerKind);
type ReviewRole = "tourist" | "driver" | "guide" | "resort" | "restaurant";
const usernameOf = (role: ReviewRole) => `google_review_${role}`;

/** Its own town, with the same open services and public places as the real one. Bookings stay closed: no settings. */
async function reviewTown(ctx: MutationCtx): Promise<Id<"tenants">> {
  const real = await tenantBySlug(ctx, "bolinao");
  const old = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", REVIEW_TOWN)).unique();
  if (old) {
    await ctx.db.patch("tenants", old._id, { services: real.services });
    return old._id;
  }
  const id = await ctx.db.insert("tenants", { slug: REVIEW_TOWN, name: "Kadao Review", timezone: real.timezone, services: real.services, emergencyNumbers: [] });
  const places = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", real._id)).take(100);
  for (const { _id, _creationTime, ...place } of places) await ctx.db.insert("destinations", { ...place, tenantId: id });
  return id;
}

/** The sample record behind a partner's screens, made once. */
async function sampleRecord(ctx: MutationCtx, role: ReviewRole, me: Doc<"profiles">) {
  const { tenantId, _id: profileId } = me;
  const pin = { lat: 16.388, lng: 119.894 };
  if (role === "driver") {
    const old = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).unique();
    if (!old) await ctx.db.insert("drivers", {
      tenantId, profileId, licenseNo: "SAMPLE-0001", registrationNo: "SAMPLE-0001", plate: "SAMPLE 1", vehicle: "tricycle", vehicleDescription: "Sample tricycle",
      seats: 4, termsAcceptedAt: Date.now(), status: "approved", hasSmartphone: true, yearsActive: 0, rating: 0, ratingCount: 0, tripCount: 0,
      papers: { licenseExpiresOn: "2035-12-31", registrationExpiresOn: "2035-12-31", checkedBy: profileId, checkedAt: Date.now() },
    });
  } else if (role === "guide") {
    const old = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).unique();
    if (!old) await ctx.db.insert("guides", {
      tenantId, profileId, bio: "Sample guide for app review.", specialties: ["Beaches"], certificate: null, status: "approved",
      rates: { hourly: 30000, photoAddOn: null, fullDayPackage: null }, visible: true, rating: 0, ratingCount: 0, toursServed: 0,
    });
  } else if (role === "resort") {
    const old = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", tenantId).eq("ownerId", profileId)).first();
    if (old) return;
    const resortId = await ctx.db.insert("resorts", {
      tenantId, ownerId: profileId, name: "Sample Beach Resort", description: "Sample listing for app review.", stayType: "resort", rating: 0, ratingCount: 0, permit: null, location: pin,
    });
    await ctx.db.insert("rooms", { tenantId, resortId, name: "Sample Room", nightlyRate: 150000, capacity: 2, units: 2, description: "Sample room for app review." });
  } else if (role === "restaurant") {
    const old = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", profileId)).first();
    if (old) return;
    const restaurantId = await ctx.db.insert("restaurants", {
      tenantId, ownerId: profileId, name: "Sample Seafood Grill", description: "Sample listing for app review.", cuisine: "Seafood", address: "Sample address",
      openingHours: "8:00 AM - 8:00 PM", phone: null, status: "approved", acceptsPreorders: false, location: pin,
    });
    await ctx.db.insert("menuItems", { tenantId, restaurantId, name: "Sample Grilled Fish", description: "Sample dish for app review.", category: "Mains", price: 25000, available: true, serves: 2 });
  }
}

/** An account with this name in another town belongs to someone else: never touched. */
async function reviewAccount(ctx: MutationCtx, role: ReviewRole, tenantId: Id<"tenants">) {
  const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", usernameOf(role))).unique();
  if (profile && profile.tenantId !== tenantId) throw new ConvexError({ code: "driver_username_taken", username: profile.username });
  return profile;
}

export const setup = internalMutation({
  args: { accounts: v.array(v.object({ role: reviewRole, password: v.string(), alsoRoles: v.optional(v.array(reviewRole)) })) },
  returns: v.array(v.object({ role: reviewRole, username: v.string(), created: v.boolean() })),
  handler: async (ctx, { accounts }) => {
    const tenantId = await reviewTown(ctx);
    const done = [];
    for (const { role, password, alsoRoles } of accounts) {
      const username = usernameOf(role);
      const old = await reviewAccount(ctx, role, tenantId);
      if (old) {
        if (!old.userId) throw new ConvexError({ code: "invalid_new_account", username });
        const saved = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, { userId: old.userId, password, minimumLength: 12 });
        if (!saved.success) throw new ConvexError({ code: "invalid_new_account" });
        await ctx.db.patch("profiles", old._id, { activeRole: role, suspended: false });
      }
      const profileId = old?._id ?? await createUsernameAccount(ctx, { tenantId, username, password, name: `Review ${role[0]!.toUpperCase()}${role.slice(1)}`, phone: null, role });
      const roles = [...new Set([role, ...(alsoRoles ?? [])])];
      await ctx.db.patch("profiles", profileId, { roles });
      const me = (await ctx.db.get("profiles", profileId))!;
      for (const r of roles) await sampleRecord(ctx, r, me);
      await audit(ctx, { tenantId, actorId: profileId, action: "review_account.setup", entity: "profiles", entityId: profileId });
      done.push({ role, username, created: !old });
    }
    return done;
  },
});

/** Turns every reviewer account off, for example if a password leaked. `setup` turns them on again. */
export const suspend = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const town = await tenantBySlug(ctx, REVIEW_TOWN);
    const people = await ctx.db.query("profiles").withIndex("by_tenantId", (q) => q.eq("tenantId", town._id)).take(50);
    for (const p of people) await ctx.db.patch("profiles", p._id, { suspended: true });
    return people.length;
  },
});
