import { verificationTier } from "@kadao/core";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { compareValues, ConvexError, v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { activeBookingForDriver, takeDriverOffDuty } from "./lib/dispatch";
import { localDate } from "./lib/time";
import { personalDetailsFields, validatePersonalDetails } from "./lib/personalDetails";
import { role } from "./schema";

const access = v.union(v.literal("active"), v.literal("suspended"), v.literal("unlinked"));
const account = v.object({
  id: v.id("profiles"), name: v.string(), username: v.string(), roles: v.array(role),
  activeRole: role, suspended: v.boolean(), linked: v.boolean(),
});
const detailsPatch = v.object(personalDetailsFields).partial();
const revealedDetails = v.object({ ...personalDetailsFields, phone: v.union(v.string(), v.null()) });

function accountRow(profile: Doc<"profiles">) {
  return {
    id: profile._id, name: profile.name, username: profile.username, roles: profile.roles,
    activeRole: profile.activeRole, suspended: profile.suspended, linked: profile.userId !== null || Boolean(profile.clerkTokenIdentifier),
  };
}

/**
 * Admins manage everyone but staff admins; the super admin also manages admins (for example to suspend a
 * misbehaving one). Nobody manages a super admin or themselves here.
 */
function canManage(actor: Doc<"profiles">, target: Doc<"profiles">) {
  if (actor._id === target._id || target.roles.includes("super_admin")) return false;
  return actor.activeRole === "super_admin" || !target.roles.includes("admin");
}

function canManageDetails(actor: Doc<"profiles">, target: Doc<"profiles">) {
  return actor._id === target._id || actor.activeRole === "super_admin" || canManage(actor, target);
}

export const list = query({
  args: { paginationOpts: paginationOptsValidator, activeRole: v.optional(role), access: v.optional(access), search: v.optional(v.string()) },
  returns: paginationResultValidator(account),
  handler: async (ctx, { paginationOpts, activeRole, access, search }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const profiles = ctx.db.query("profiles");
    const scoped = activeRole
      ? profiles.withIndex("by_tenantId_and_activeRole", (q) => q.eq("tenantId", actor.tenantId).eq("activeRole", activeRole))
      : profiles.withIndex("by_tenantId", (q) => q.eq("tenantId", actor.tenantId));
    const result = await scoped.order("desc").paginate({
      ...paginationOpts,
      numItems: Number.isSafeInteger(paginationOpts.numItems) ? Math.max(1, Math.min(50, paginationOpts.numItems)) : 20,
      maximumRowsRead: 100,
      maximumBytesRead: 1024 * 1024,
    });
    const needle = search?.slice(0, 160).trim().toLowerCase();
    const page = result.page.map(accountRow).filter((row) => {
      const state = row.suspended ? "suspended" : row.linked ? "active" : "unlinked";
      return (!access || access === state) && (!needle || [row.name, row.username].some((value) => value.toLowerCase().includes(needle)));
    });
    return { ...result, page };
  },
});

export const detail = query({
  args: { profileId: v.string() },
  handler: async (ctx, { profileId }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const id = ctx.db.normalizeId("profiles", profileId);
    const target = id ? await ctx.db.get("profiles", id) : null;
    if (!target || target.tenantId !== actor.tenantId) return null;
    const [driver, guide, resorts] = await Promise.all([
      target.roles.includes("driver") ? ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique() : null,
      target.roles.includes("guide") ? ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique() : null,
      target.roles.includes("resort") ? ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) =>
        q.eq("tenantId", actor.tenantId).eq("ownerId", target._id)).take(11) : [],
    ]);
    const today = localDate(Date.now());
    return {
      ...accountRow(target),
      manageable: canManage(actor, target),
      detailsManageable: canManageDetails(actor, target),
      driver: driver?.tenantId === actor.tenantId ? { status: driver.status, plate: driver.plate, todaMemberNo: driver.todaMemberNo } : null,
      guide: guide?.tenantId === actor.tenantId ? { status: guide.status, certificate: guide.certificate } : null,
      resorts: resorts.slice(0, 10).map((resort) => ({ id: resort._id, name: resort.name, status: verificationTier(resort.permit, today) })),
      moreResorts: resorts.length > 10,
    };
  },
});

export const revealPersonalDetails = mutation({
  args: { profileId: v.id("profiles") },
  returns: revealedDetails,
  handler: async (ctx, { profileId }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const target = await ctx.db.get("profiles", profileId);
    if (!target || target.tenantId !== actor.tenantId) throw new ConvexError({ code: "profile_missing" });
    if (!canManageDetails(actor, target)) throw new ConvexError({ code: "forbidden" });
    await audit(ctx, {
      tenantId: actor.tenantId, actorId: actor._id, action: "user.reveal_details",
      entity: "profiles", entityId: target._id,
    });
    return {
      name: target.name, phone: target.phone, birthday: target.birthday ?? null,
      address: target.address ?? null, emergencyContact: target.emergencyContact ?? null,
    };
  },
});

export const updatePersonalDetails = mutation({
  args: { profileId: v.id("profiles"), expected: v.optional(revealedDetails), ...detailsPatch.fields },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const target = await ctx.db.get("profiles", args.profileId);
    if (!target || target.tenantId !== actor.tenantId) throw new ConvexError({ code: "profile_missing" });
    if (!canManageDetails(actor, target)) throw new ConvexError({ code: "forbidden" });
    const normalized = validatePersonalDetails(args, localDate(Date.now()));
    const fields = (Object.keys(normalized) as (keyof typeof normalized)[])
      .filter((key) => compareValues(normalized[key], target[key]) !== 0);
    if (!fields.length) return null;
    const expected = args.expected;
    if (expected && fields.some((key) => compareValues(expected[key], target[key] ?? null) !== 0)) {
      throw new ConvexError({ code: "profile_details_changed" });
    }
    await ctx.db.patch("profiles", target._id, Object.fromEntries(fields.map((key) => [key, normalized[key]])));
    await audit(ctx, {
      tenantId: actor.tenantId, actorId: actor._id, action: "user.update_details",
      entity: "profiles", entityId: target._id, detail: fields.join(", "),
    });
    return null;
  },
});

export const update = mutation({
  args: { profileId: v.id("profiles"), name: v.optional(v.string()), suspended: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const target = await ctx.db.get("profiles", args.profileId);
    if (!target || target.tenantId !== actor.tenantId) throw new ConvexError({ code: "profile_missing" });
    if (!canManage(actor, target)) throw new ConvexError({ code: "forbidden" });

    if (args.name !== undefined) {
      const name = args.name.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
      if (!name || name.length > 80) throw new ConvexError({ code: "invalid_account_name" });
      if (name !== target.name) {
        await ctx.db.patch("profiles", target._id, { name });
        await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "user.rename", entity: "profiles", entityId: target._id });
      }
    }
    if (args.suspended !== undefined && args.suspended !== target.suspended) {
      if (args.suspended && target.roles.includes("driver")) {
        const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique();
        if (driver?.tenantId === actor.tenantId) {
          const trip = await activeBookingForDriver(ctx, driver._id);
          if (trip?.status === "in_progress") throw new ConvexError({ code: "account_driver_on_trip" });
          await takeDriverOffDuty(ctx, driver);
        }
      }
      await ctx.db.patch("profiles", target._id, { suspended: args.suspended });
      await audit(ctx, {
        tenantId: actor.tenantId, actorId: actor._id, action: args.suspended ? "user.suspend" : "user.reactivate",
        entity: "profiles", entityId: target._id,
      });
    }
    return null;
  },
});
