import { verificationTier } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { activeBookingForDriver, takeDriverOffDuty } from "./lib/dispatch";
import { localDate } from "./lib/time";

function accountRow(profile: Doc<"profiles">) {
  return {
    id: profile._id, name: profile.name, username: profile.username, roles: profile.roles,
    activeRole: profile.activeRole, suspended: profile.suspended, linked: profile.userId !== null || Boolean(profile.clerkTokenIdentifier),
  };
}

function canManage(actor: Doc<"profiles">, target: Doc<"profiles">) {
  return actor._id !== target._id && !target.roles.some((role) => role === "admin" || role === "super_admin");
}

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const result = await ctx.db.query("profiles").withIndex("by_tenantId", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(50, paginationOpts.numItems) });
    return { ...result, page: result.page.map(accountRow) };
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
      driver: driver?.tenantId === actor.tenantId ? { status: driver.status, plate: driver.plate, todaMemberNo: driver.todaMemberNo } : null,
      guide: guide?.tenantId === actor.tenantId ? { status: guide.status, certificate: guide.certificate } : null,
      resorts: resorts.slice(0, 10).map((resort) => ({ id: resort._id, name: resort.name, status: verificationTier(resort.permit, today) })),
      moreResorts: resorts.length > 10,
    };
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
