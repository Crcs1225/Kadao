import { SHARE_MEDIUMS, RETENTION_DAYS } from "@kadao/core";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { requirePermission, requireProfile } from "./lib/auth";
import { canBrowseService } from "./lib/tenant";
import { purgeDailyCounters, takeDailySlot } from "./lib/dailyCounter";
import { DAY_MS, localDate } from "./lib/time";
import { bumpTraffic } from "./lib/traffic";

/**
 * Shared listing links (G-01, decided 2026-12-14). Links shared from a listing page carry
 * `utm_source=tourist_share`, `utm_medium` (one of SHARE_MEDIUMS: share sheet, copied link or the app) and, for a signed-in customer, `ref=<code>`.
 * A visit from such a link counts once per visitor, listing and day, credited to the sharer when the code is
 * known. Sharers never see who opened their link.
 */

const CODE = /^[a-z2-9]{8}$/;
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const VISITOR = /^[a-z0-9]{16,40}$/;
const MEDIUMS = new Set<string>(SHARE_MEDIUMS);
const MAX_PER_VISITOR_DAY = 40;
const MAX_PER_TOWN_DAY = 5000;
/** Visits a day that count for one listing: a script rotating visitor ids cannot pump one listing's numbers. */
const MAX_PER_LISTING_DAY = 150;
const SUMMARY_READ_LIMIT = 4000;

const kindArg = v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"));
type Kind = "resort" | "restaurant" | "guide";

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** The signed-in customer's share code, made on first use. */
export const myCode = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const mine = await ctx.db.query("shareCodes").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).first();
    if (mine) return mine.code;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = newCode();
      if (await ctx.db.query("shareCodes").withIndex("by_code", (q) => q.eq("code", code)).first()) continue;
      await ctx.db.insert("shareCodes", { profileId: me._id, code });
      return code;
    }
    throw new Error("share_code_unavailable");
  },
});

/** The listing a shared link points to, if it is public in this town. */
async function listingName(ctx: QueryCtx, tenant: Doc<"tenants">, kind: Kind, id: string): Promise<string | null> {
  if (kind === "resort") {
    const rid = ctx.db.normalizeId("resorts", id);
    const doc = rid ? await ctx.db.get("resorts", rid) : null;
    return doc && doc.tenantId === tenant._id && (await canBrowseService(ctx, tenant, "stays")) ? doc.name : null;
  }
  if (kind === "restaurant") {
    const rid = ctx.db.normalizeId("restaurants", id);
    const doc = rid ? await ctx.db.get("restaurants", rid) : null;
    return doc && doc.tenantId === tenant._id && doc.status === "approved" && (await canBrowseService(ctx, tenant, "restaurants")) ? doc.name : null;
  }
  const gid = ctx.db.normalizeId("guides", id);
  const guide = gid ? await ctx.db.get("guides", gid) : null;
  if (!guide || guide.tenantId !== tenant._id || guide.status !== "approved" || !(await canBrowseService(ctx, tenant, "guides"))) return null;
  return (await ctx.db.get("profiles", guide.profileId))?.name ?? null;
}

/** Count one visit from a shared link. Quietly ignores repeats and bad input; an unknown code counts without a sharer. */
export const visit = mutation({
  args: { tenantSlug: v.string(), kind: kindArg, listingId: v.string(), ref: v.optional(v.string()), medium: v.optional(v.string()), visitor: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!VISITOR.test(args.visitor) || args.listingId.length > 64) return null;
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", args.tenantSlug)).unique();
    if (!tenant || !(await listingName(ctx, tenant, args.kind, args.listingId))) return null;
    const day = localDate(Date.now());
    const today = await ctx.db.query("shareVisits").withIndex("by_visitor_and_day", (q) => q.eq("visitor", args.visitor).eq("day", day)).take(MAX_PER_VISITOR_DAY);
    if (today.length >= MAX_PER_VISITOR_DAY || today.some((row) => row.listingId === args.listingId)) return null;
    // Its own daily cap: a flood of share visits never stops listing leads from being counted.
    if (!(await takeDailySlot(ctx, tenant._id, "shares_listing", `${day}:${args.listingId}`, MAX_PER_LISTING_DAY))) return null;
    if (!(await takeDailySlot(ctx, tenant._id, "shares", day, MAX_PER_TOWN_DAY))) return null;
    const ref = args.ref?.trim().toLowerCase();
    const sharer = ref && CODE.test(ref) ? await ctx.db.query("shareCodes").withIndex("by_code", (q) => q.eq("code", ref)).first() : null;
    await ctx.db.insert("shareVisits", {
      tenantId: tenant._id, kind: args.kind, listingId: args.listingId, sharerId: sharer?.profileId ?? null,
      medium: args.medium && MEDIUMS.has(args.medium) ? args.medium : "unknown", visitor: args.visitor, day, at: Date.now(),
    });
    await bumpTraffic(ctx, { tenantId: tenant._id, day, kind: args.kind, listingId: args.listingId }, { shares: 1 });
    return null;
  },
});

/** Admin Listing Leads: visits from shared links per listing, and the top sharers (code and first name). */
export const summary = query({
  args: { days: v.number() },
  handler: async (ctx, { days }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const tenant = (await ctx.db.get("tenants", me.tenantId))!;
    const span = Math.min(90, Math.max(1, Math.round(days)));
    const rows = await ctx.db.query("shareVisits").withIndex("by_tenantId_and_at", (q) => q.eq("tenantId", me.tenantId).gte("at", Date.now() - span * DAY_MS))
      .order("desc").take(SUMMARY_READ_LIMIT + 1);
    const listings = new Map<string, { kind: Kind; visits: number; sharers: Set<string> }>();
    const sharers = new Map<Id<"profiles">, number>();
    for (const row of rows.slice(0, SUMMARY_READ_LIMIT)) {
      const l = listings.get(row.listingId) ?? { kind: row.kind, visits: 0, sharers: new Set<string>() };
      l.visits += 1;
      if (row.sharerId) {
        l.sharers.add(row.sharerId);
        sharers.set(row.sharerId, (sharers.get(row.sharerId) ?? 0) + 1);
      }
      listings.set(row.listingId, l);
    }
    const top = [...listings.entries()].sort((a, b) => b[1].visits - a[1].visits).slice(0, 50);
    const topSharers = [...sharers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    return {
      truncated: rows.length > SUMMARY_READ_LIMIT,
      total: Math.min(rows.length, SUMMARY_READ_LIMIT),
      listings: await Promise.all(top.map(async ([listingId, l]) => ({
        listingId, kind: l.kind, name: (await listingName(ctx, tenant, l.kind, listingId)) ?? "Removed listing", visits: l.visits, sharers: l.sharers.size,
      }))),
      sharers: await Promise.all(topSharers.map(async ([profileId, visits]) => {
        const code = (await ctx.db.query("shareCodes").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).first())?.code ?? "—";
        const firstName = (await ctx.db.get("profiles", profileId))?.name.split(/\s+/)[0] ?? "Deleted account";
        return { code, firstName, visits };
      })),
    };
  },
});

/** Daily: share visits older than 180 days are deleted. */
export const purgeOld = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const before = Date.now() - RETENTION_DAYS.shareVisits * DAY_MS;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      const old = await ctx.db.query("shareVisits").withIndex("by_tenantId_and_at", (q) => q.eq("tenantId", tenant._id).lt("at", before)).take(500);
      for (const row of old) await ctx.db.delete("shareVisits", row._id);
      await purgeDailyCounters(ctx, tenant._id, "shares", localDate(Date.now() - DAY_MS));
      await purgeDailyCounters(ctx, tenant._id, "shares_listing", localDate(Date.now() - DAY_MS));
      await purgeDailyCounters(ctx, tenant._id, "leads_listing", localDate(Date.now() - DAY_MS));
    }
    return null;
  },
});
