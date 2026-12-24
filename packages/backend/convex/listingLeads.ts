import { CONTACT_CHANNELS, cleanContact, leadSource, type ContactChannel, RETENTION_DAYS } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { requirePermission, signedInProfile } from "./lib/auth";
import { takeDailySlot } from "./lib/dailyCounter";
import { canBrowseService } from "./lib/tenant";
import { localDate } from "./lib/time";
import { bumpTraffic } from "./lib/traffic";

/**
 * Free-listing leads (decided 2026-12-13). Resorts and restaurants that are not Kadao partners yet
 * are listed with their own socials. A tourist opening one, or tapping one of its contact links, is
 * counted with where they came from, so the admins can show a business the guests Kadao sends it.
 *
 * Anyone can send these (no account), so each visitor counts once per listing, event and day, and
 * the visitor id is a random browser id, never a person.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Rows a summary reads at most: enough for the pilot; the page says when it is cut short. */
const SUMMARY_READ_LIMIT = 4000;
const VISITOR = /^[a-z0-9]{16,40}$/;
/** Leads one visitor id can add in a day, and a town in a day: a script cannot flood the table. */
const MAX_PER_VISITOR_DAY = 40;
const MAX_PER_TOWN_DAY = 5000;
/** Leads that count for one listing a day: rotating visitor ids cannot pump one listing's report. */
const MAX_PER_LISTING_DAY = 300;

const kindArg = v.union(v.literal("resort"), v.literal("restaurant"));
const channelArg = v.union(v.literal("facebook"), v.literal("instagram"), v.literal("website"), v.literal("phone"));

type Listing = { kind: "resort"; doc: Doc<"resorts"> } | { kind: "restaurant"; doc: Doc<"restaurants"> };

/** The cleaned contact links of a listing (only the ones that pass the rules). */
export function listingContacts(listing: Listing): Partial<Record<ContactChannel, string>> {
  const d = listing.doc;
  const raw: Record<ContactChannel, string | null | undefined> = {
    facebook: d.facebookUrl, instagram: d.instagramUrl, website: d.websiteUrl,
    phone: listing.kind === "resort" ? listing.doc.contactPhone : listing.doc.phone,
  };
  const out: Partial<Record<ContactChannel, string>> = {};
  for (const channel of CONTACT_CHANNELS) {
    const value = raw[channel];
    const clean = value ? cleanContact(channel, value) : null;
    if (clean) out[channel] = clean;
  }
  return out;
}

/** Partners take inquiries and bookings on Kadao; free listings send tourists to their own socials. */
export const isPartner = (listing: Listing) => listing.doc.ownerId !== null;

export async function findListing(ctx: QueryCtx, tenantId: Id<"tenants">, kind: "resort" | "restaurant", id: string): Promise<Listing | null> {
  if (kind === "resort") {
    const rid = ctx.db.normalizeId("resorts", id);
    const doc = rid ? await ctx.db.get("resorts", rid) : null;
    return doc && doc.tenantId === tenantId ? { kind, doc } : null;
  }
  const rid = ctx.db.normalizeId("restaurants", id);
  const doc = rid ? await ctx.db.get("restaurants", rid) : null;
  return doc && doc.tenantId === tenantId ? { kind, doc } : null;
}

/** Count one view of a listing page or one tap on a contact link. Quietly ignores repeats and bad input. */
export const track = mutation({
  args: {
    tenantSlug: v.string(),
    kind: kindArg,
    listingId: v.string(),
    event: v.union(v.literal("view"), v.literal("contact")),
    channel: v.optional(channelArg),
    visitor: v.string(),
    via: v.union(v.literal("web"), v.literal("app")),
    source: v.optional(v.string()),
    medium: v.optional(v.string()),
    campaign: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!VISITOR.test(args.visitor) || args.listingId.length > 64) return null;
    if ((args.event === "contact") !== (args.channel !== undefined)) return null;
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", args.tenantSlug)).unique();
    if (!tenant || !(await canBrowseService(ctx, tenant, args.kind === "resort" ? "stays" : "restaurants"))) return null;
    const listing = await findListing(ctx, tenant._id, args.kind, args.listingId);
    if (!listing || (listing.kind === "restaurant" && listing.doc.status !== "approved")) return null;
    const channel = args.channel ?? null;
    if (channel && !listingContacts(listing)[channel]) return null;
    // An app open has no referrer: it is its own source unless tagged.
    const from = args.source
      ? leadSource({ source: args.source, medium: args.medium, campaign: args.campaign }, null, null)
      : args.via === "app" ? { source: "kadao_app", medium: "app", campaign: null } : { source: "direct", medium: "none", campaign: null };
    const day = localDate(Date.now());
    const listingId = listing.doc._id as string;
    // Once a day per visitor, listing, event, link and source: a second visit from another post still counts.
    const today = await ctx.db.query("listingLeads").withIndex("by_visitor_and_day", (q) => q.eq("visitor", args.visitor).eq("day", day)).take(MAX_PER_VISITOR_DAY);
    if (today.length >= MAX_PER_VISITOR_DAY) return null;
    if (today.some((row) => row.listingId === listingId && row.event === args.event && row.channel === channel && row.source === from.source && row.medium === from.medium)) return null;
    // The owner looking at their own page is not a guest Kadao sent.
    const me = await signedInProfile(ctx);
    if (me && me._id === listing.doc.ownerId) return null;
    if (!(await takeDailySlot(ctx, tenant._id, "leads_listing", `${day}:${listingId}`, MAX_PER_LISTING_DAY))) return null;
    const counter = await ctx.db.query("listingLeadDays").withIndex("by_tenantId_and_day", (q) => q.eq("tenantId", tenant._id).eq("day", day)).unique();
    if ((counter?.count ?? 0) >= MAX_PER_TOWN_DAY) return null;
    if (counter) await ctx.db.patch("listingLeadDays", counter._id, { count: counter.count + 1 });
    else await ctx.db.insert("listingLeadDays", { tenantId: tenant._id, day, count: 1 });
    await ctx.db.insert("listingLeads", {
      tenantId: tenant._id, kind: args.kind, listingId, event: args.event, channel,
      source: from.source, medium: from.medium, campaign: from.campaign, via: args.via,
      visitor: args.visitor, day, at: Date.now(),
    });
    const firstView = args.event === "view" && !today.some((row) => row.listingId === listingId && row.event === "view");
    await bumpTraffic(ctx, { tenantId: tenant._id, day, kind: args.kind, listingId },
      args.event === "view" ? { views: 1, ...(firstView ? { visitors: 1 } : {}) } : { contacts: 1 },
      args.event === "view" ? `${from.source}/${from.medium}` : undefined);
    return null;
  },
});

// ───────────────────────── admin ─────────────────────────

type Tally = { views: number; contacts: number; visitors: Set<string>; channels: Partial<Record<ContactChannel, number>>; sources: Map<string, number>; last: number };

/** Leads per listing over the last days, with every listing shown (free ones first, by contacts). */
export const summary = query({
  args: { days: v.number() },
  handler: async (ctx, { days }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const span = Math.min(90, Math.max(1, Math.round(days)));
    const since = Date.now() - span * DAY_MS;
    const rows = await ctx.db.query("listingLeads").withIndex("by_tenantId_and_at", (q) => q.eq("tenantId", me.tenantId).gte("at", since))
      .order("desc").take(SUMMARY_READ_LIMIT + 1);
    const tallies = new Map<string, Tally>();
    const sources = new Map<string, { views: number; contacts: number }>();
    for (const row of rows.slice(0, SUMMARY_READ_LIMIT)) {
      const t: Tally = tallies.get(row.listingId) ?? { views: 0, contacts: 0, visitors: new Set(), channels: {}, sources: new Map(), last: 0 };
      if (row.event === "view") t.views += 1;
      else {
        t.contacts += 1;
        if (row.channel) t.channels[row.channel] = (t.channels[row.channel] ?? 0) + 1;
      }
      t.visitors.add(row.visitor);
      const key = `${row.source} / ${row.medium}`;
      t.sources.set(key, (t.sources.get(key) ?? 0) + 1);
      t.last = Math.max(t.last, row.at);
      tallies.set(row.listingId, t);
      const s = sources.get(key) ?? { views: 0, contacts: 0 };
      if (row.event === "view") s.views += 1; else s.contacts += 1;
      sources.set(key, s);
    }
    const [resorts, restaurants] = await Promise.all([
      ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200),
      ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).take(200),
    ]);
    const listings: Listing[] = [...resorts.map((doc) => ({ kind: "resort" as const, doc })), ...restaurants.map((doc) => ({ kind: "restaurant" as const, doc }))];
    const present = listings.map((l) => {
      const t = tallies.get(l.doc._id);
      return {
        id: l.doc._id as string, kind: l.kind, name: l.doc.name, partner: isPartner(l),
        contactLinks: Object.keys(listingContacts(l)) as ContactChannel[],
        views: t?.views ?? 0, contacts: t?.contacts ?? 0, visitors: t?.visitors.size ?? 0,
        channels: t?.channels ?? {}, lastAt: t?.last ?? null,
        topSources: [...(t?.sources ?? new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, count]) => ({ name, count })),
      };
    }).sort((a, b) => Number(a.partner) - Number(b.partner) || b.contacts - a.contacts || b.views - a.views || a.name.localeCompare(b.name));
    return {
      days: span,
      truncated: rows.length > SUMMARY_READ_LIMIT,
      totals: { views: present.reduce((s, l) => s + l.views, 0), contacts: present.reduce((s, l) => s + l.contacts, 0) },
      listings: present,
      sources: [...sources].map(([name, s]) => ({ name, ...s })).sort((a, b) => b.contacts + b.views - (a.contacts + a.views)).slice(0, 15),
    };
  },
});

/** The latest leads, newest first, with the listing's name. */
export const recent = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await ctx.db.query("listingLeads").withIndex("by_tenantId_and_at", (q) => q.eq("tenantId", me.tenantId))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(50, paginationOpts.numItems) });
    const names = new Map<string, string>();
    const page = await Promise.all(result.page.map(async (row) => {
      if (!names.has(row.listingId)) {
        const listing = await findListing(ctx, me.tenantId, row.kind, row.listingId);
        names.set(row.listingId, listing?.doc.name ?? "Removed listing");
      }
      return {
        _id: row._id, at: row.at, kind: row.kind, listingId: row.listingId, name: names.get(row.listingId)!,
        event: row.event, channel: row.channel, source: row.source, medium: row.medium, campaign: row.campaign, via: row.via,
      };
    }));
    return { ...result, page };
  },
});

export const purgeOld = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const before = Date.now() - RETENTION_DAYS.listingLeads * DAY_MS;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      const old = await ctx.db.query("listingLeads").withIndex("by_tenantId_and_at", (q) => q.eq("tenantId", tenant._id).lt("at", before)).take(1000);
      for (const row of old) await ctx.db.delete("listingLeads", row._id);
      const oldDays = await ctx.db.query("listingLeadDays").withIndex("by_tenantId_and_day", (q) => q.eq("tenantId", tenant._id).lt("day", localDate(before))).take(500);
      for (const row of oldDays) await ctx.db.delete("listingLeadDays", row._id);
    }
    return null;
  },
});
