import { isPapersDate, papersAllowOffers, papersStatus } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { cleanDriverDetails, driverDetailsArgs } from "./lib/driverDetails";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { takeDriverOffDuty } from "./lib/dispatch";
import { localDate } from "./lib/time";
import { createUsernameAccount } from "./lib/usernameAccount";
import { requireInTown, requireNotAboutMe } from "./lib/town";
import { addNotification } from "./lib/notifications";
import { adminListPage, matches, verificationStatus } from "./lib/adminPages";

/** Admin: driver accounts, verification and papers (split from admin.ts, 2026-12-11). */
export const createDriverAccount = mutation({
  args: {
    username: v.string(), password: v.string(), name: v.string(), ...driverDetailsArgs,
  },
  returns: v.id("drivers"),
  handler: async (ctx, args) => {
    const admin = await requirePermission(ctx, "verification:manage");
    const details = cleanDriverDetails(args);
    const tenantId = admin.tenantId;
    const profileId = await createUsernameAccount(ctx, { tenantId, username: args.username, password: args.password, name: args.name, phone: null, role: "driver" });
    const driverId = await ctx.db.insert("drivers", {
      tenantId, profileId, ...details,
      status: "pending", hasSmartphone: args.hasSmartphone, yearsActive: 0, rating: 0, ratingCount: 0, tripCount: 0,
    });
    await audit(ctx, { tenantId, actorId: admin._id, action: "driver.create_account", entity: "drivers", entityId: driverId });
    return driverId;
  },
});

async function driverRow(ctx: QueryCtx, d: Doc<"drivers">) {
  const p = await ctx.db.get("profiles", d.profileId);
  return { papers: d.papers ? { licenseExpiresOn: d.papers.licenseExpiresOn, registrationExpiresOn: d.papers.registrationExpiresOn } : null, papersState: papersStatus(d.papers, localDate(Date.now())).state,
    _id: d._id, name: p?.name ?? "", username: p?.username ?? "", licenseNo: d.licenseNo ?? "", registrationNo: d.registrationNo ?? null, termsAccepted: d.termsAcceptedAt !== undefined, plate: d.plate, status: d.status, rating: d.rating, tripCount: d.tripCount, hasSmartphone: d.hasSmartphone };
}

export const driverPage = query({
  args: { paginationOpts: paginationOptsValidator, status: v.optional(verificationStatus), search: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const status = args.status;
    const listed = ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => {
      const tenant = q.eq("tenantId", me.tenantId);
      return status ? tenant.eq("status", status) : tenant;
    });
    return await adminListPage<"drivers", Awaited<ReturnType<typeof driverRow>>>(listed, args.paginationOpts, {
      narrowed: Boolean(args.search?.trim()),
      rows: (docs) => Promise.all(docs.map((d) => driverRow(ctx, d))),
      keep: (row) => matches(args.search, row.name, row.username, row.licenseNo, row.plate),
    });
  },
});

export const driverCapacity = query({
  args: { activeDrivers: v.array(v.id("drivers")) },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { activeDrivers }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const approved = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).take(1001);
    if (!approved.length || approved.length > 1000) return null;
    const active = new Set(activeDrivers);
    return Math.round(approved.filter((driver) => active.has(driver._id)).length / approved.length * 100);
  },
});

export const drivers = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = [];
    for (const status of ["pending", "approved", "suspended", "rejected"] as const) {
      const docs = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).take(200);
      for (const d of docs) {
        rows.push(await driverRow(ctx, d));
      }
    }
    return rows;
  },
});

/** D-10: approve, reject or suspend a driver. Suspending takes them off duty at once. */
export const setDriverStatus = mutation({
  args: { driverId: v.id("drivers"), status: v.union(v.literal("approved"), v.literal("rejected"), v.literal("suspended")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const driver = await ctx.db.get("drivers", args.driverId);
    requireInTown(driver, me, "driver_not_found");
    requireNotAboutMe(me, driver.profileId);
    if (args.status === driver.status) return null;
    // Rejecting is for applicants. An active driver is suspended, which keeps a trip under way finishable.
    if (args.status === "rejected" && driver.status !== "pending") throw new ConvexError({ code: "invalid_status_change", from: driver.status, to: args.status });
    await ctx.db.patch("drivers", driver._id, { status: args.status });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "driver.set_status", entity: "drivers", entityId: driver._id, detail: `${driver.status} -> ${args.status}` });
    if (args.status !== "approved") await takeDriverOffDuty(ctx, { ...driver, status: args.status });
    const [title, body] = args.status === "approved"
      ? ["You are approved as a Kadao driver", "Go online in the Kadao app to get ride offers."]
      : args.status === "suspended"
        ? ["Your driver account is paused", "You get no new rides for now. Finish a trip you already started. Contact Kadao to ask why."]
        : ["Your driver application was not approved", "Contact Kadao to ask what is missing."];
    await addNotification(ctx, { tenantId: driver.tenantId, profileId: driver.profileId, title, body });
    return null;
  },
});

/**
 * R-07: record the license and OR/CR expiry dates after checking the papers. Renewed papers clear the
 * reminders; expired ones take the driver offline at once.
 */
export const setDriverPapers = mutation({
  args: { driverId: v.id("drivers"), licenseExpiresOn: v.string(), registrationExpiresOn: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const driver = await ctx.db.get("drivers", args.driverId);
    requireInTown(driver, me, "driver_not_found");
    requireNotAboutMe(me, driver.profileId);
    if (!isPapersDate(args.licenseExpiresOn) || !isPapersDate(args.registrationExpiresOn)) throw new ConvexError({ code: "invalid_date" });
    const papers = { licenseExpiresOn: args.licenseExpiresOn, registrationExpiresOn: args.registrationExpiresOn, checkedBy: me._id, checkedAt: Date.now() };
    await ctx.db.patch("drivers", driver._id, { papers, papersReminder: undefined });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "driver.set_papers", entity: "drivers", entityId: driver._id, detail: `license until ${args.licenseExpiresOn}, OR/CR until ${args.registrationExpiresOn}` });
    if (!papersAllowOffers(papers, localDate(Date.now()))) await takeDriverOffDuty(ctx, driver);
    return null;
  },
});
