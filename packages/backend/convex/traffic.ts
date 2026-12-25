import { formatPesoExact, RETENTION_DAYS } from "@kadao/core";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requirePermission, requireProfile } from "./lib/auth";
import { purgeDailyCounters, takeDailySlot } from "./lib/dailyCounter";
import { addressOf, emailBody, RESERVED, sendCountedEmail } from "./lib/emailBudget";
import { addNotification } from "./lib/notifications";
import { myPartner, partnerDoc, partnerName, partnerOwner } from "./lib/trust";
import { DAY_MS, localDate } from "./lib/time";
import { setBookings, type TrafficKind } from "./lib/traffic";

/**
 * "Traffic we send" (G-07, decided 2026-12-14): per business, guide and driver, what Kadao brought them in a period:
 * page views, visitors, sources, contact taps, inquiries, bookings and their value, customer shares, with the change
 * from the period before. Reads the daily rows only (trafficDays), never the raw leads.
 */

const MAX_DAYS = 366;
/** Rows a table reads at most (one per listing and day): enough for the pilot; the page says when it is cut short. */
const READ_LIMIT = 8000;
/** Rows the nightly count reads per kind: far more than a town's day of bookings. */
const NIGHT_LIMIT = 3000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const manilaStart = (day: string) => Date.parse(`${day}T00:00:00+08:00`);
const addDays = (day: string, n: number) => localDate(manilaStart(day) + n * DAY_MS + 12 * 3_600_000);

/** Days the nightly count redoes: a tour or order marked done a day or two late is still counted on its day. */
const RECOUNT_DAYS = 3;

/** Nightly: bookings on Kadao of the last few days (or one given day), per stay, guide, restaurant and driver. */
export const countBookings = internalMutation({
  args: { day: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const today = localDate(Date.now());
    const days = args.day && DATE.test(args.day) ? [args.day] : Array.from({ length: RECOUNT_DAYS }, (_, i) => addDays(today, -(i + 1)));
    // One run per town and day, each in its own transaction, so a busy day never hits the read limits.
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      for (const day of days) await ctx.scheduler.runAfter(0, internal.traffic.countDay, { tenantId: tenant._id, day });
    }
    return null;
  },
});

export const countDay = internalMutation({
  args: { tenantId: v.id("tenants"), day: v.string() },
  returns: v.null(),
  handler: async (ctx, { tenantId, day }) => {
    if (DATE.test(day)) await countTenantDay(ctx, tenantId, day);
    return null;
  },
});

async function countTenantDay(ctx: MutationCtx, tenantId: Id<"tenants">, day: string) {
  const start = manilaStart(day);
  const end = start + DAY_MS;
  const tally = new Map<string, { kind: TrafficKind; bookings: number; value: number }>();
  const add = (kind: TrafficKind, id: string, value: number) => {
    const t = tally.get(id) ?? { kind, bookings: 0, value: 0 };
    t.bookings += 1;
    t.value += value;
    tally.set(id, t);
  };
  // Rides finished that day (booked at most a few days before). Value: what the tourist paid for it.
  const rides = await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) =>
    q.eq("tenantId", tenantId).eq("status", "completed").gte("_creationTime", start - 7 * DAY_MS)).order("desc").take(NIGHT_LIMIT);
  for (const b of rides) {
    if (b.driverId && b.finishedAt !== undefined && b.finishedAt >= start && b.finishedAt < end) add("driver", b.driverId, b.quote.total);
  }
  // Stays confirmed that day.
  const stays = await ctx.db.query("resortBookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start - 60 * DAY_MS)).order("desc").take(NIGHT_LIMIT);
  for (const s of stays) {
    if (s.status === "confirmed" && s.confirmedAt !== undefined && s.confirmedAt >= start && s.confirmedAt < end) add("resort", s.resortId, s.stayPrice?.total ?? 0);
  }
  // Guide tours done that day.
  const tours = await ctx.db.query("guideBookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start - 120 * DAY_MS)).order("desc").take(NIGHT_LIMIT);
  for (const g of tours) if (g.status === "completed" && g.date === day) add("guide", g.guideId, g.quote.total);
  // Restaurant orders served that day.
  const orders = await ctx.db.query("restaurantOrders").withIndex("by_tenantId_and_status", (q) =>
    q.eq("tenantId", tenantId).eq("status", "served").gte("_creationTime", start - 60 * DAY_MS)).order("desc").take(NIGHT_LIMIT);
  for (const o of orders) if (o.date === day) add("restaurant", o.restaurantId, o.quote.itemsTotal);

  // Set, not add: running it again for the same day gives the same numbers, and one that dropped goes to zero.
  const existing = await ctx.db.query("trafficDays").withIndex("by_tenantId_and_day", (q) => q.eq("tenantId", tenantId).eq("day", day)).take(NIGHT_LIMIT);
  // Newest first, so a cut-off read misses old rows, not the day counted. If a read was cut off, never zero a row.
  const cut = [rides, stays, tours, orders].some((rows) => rows.length >= NIGHT_LIMIT);
  if (!cut) for (const row of existing) if (row.bookings > 0 && !tally.has(row.listingId)) await setBookings(ctx, row, 0, 0);
  for (const [listingId, t] of tally) await setBookings(ctx, { tenantId, day, kind: t.kind, listingId }, t.bookings, t.value);
}

type Totals = { views: number; visitors: number; contacts: number; inquiries: number; booked: number; bookedValue: number; shares: number; bookings: number; bookingValue: number };
const zero = (): Totals => ({ views: 0, visitors: 0, contacts: 0, inquiries: 0, booked: 0, bookedValue: 0, shares: 0, bookings: 0, bookingValue: 0 });
const KEYS = Object.keys(zero()) as (keyof Totals)[];

async function rowsBetween(ctx: QueryCtx, tenantId: Id<"tenants">, from: string, to: string, listingId?: string) {
  // One business's report reads its own rows, so a busy town never cuts it short.
  if (listingId) {
    const rows = await ctx.db.query("trafficDays").withIndex("by_listingId_and_day", (q) => q.eq("listingId", listingId).gte("day", from).lte("day", to)).take(READ_LIMIT + 1);
    return rows.filter((r) => r.tenantId === tenantId);
  }
  return await ctx.db.query("trafficDays").withIndex("by_tenantId_and_day", (q) => q.eq("tenantId", tenantId).gte("day", from).lte("day", to)).take(READ_LIMIT + 1);
}

async function nameOf(ctx: QueryCtx, kind: TrafficKind, id: string): Promise<string> {
  if (kind === "resort") { const n = ctx.db.normalizeId("resorts", id); return (n && (await ctx.db.get("resorts", n))?.name) || "Removed stay"; }
  if (kind === "restaurant") { const n = ctx.db.normalizeId("restaurants", id); return (n && (await ctx.db.get("restaurants", n))?.name) || "Removed restaurant"; }
  const person = kind === "guide"
    ? await (async () => { const n = ctx.db.normalizeId("guides", id); const g = n ? await ctx.db.get("guides", n) : null; return g ? await ctx.db.get("profiles", g.profileId) : null; })()
    : await (async () => { const n = ctx.db.normalizeId("drivers", id); const d = n ? await ctx.db.get("drivers", n) : null; return d ? await ctx.db.get("profiles", d.profileId) : null; })();
  return person?.name ?? (kind === "guide" ? "Removed guide" : "Removed driver");
}

/** The admin table (and, with `listingId`, one business's report): totals per row, and the period before for change. */
export const table = query({
  args: { from: v.string(), to: v.string(), listingId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    if (!DATE.test(args.from) || !DATE.test(args.to) || args.from > args.to) return null;
    const span = Math.round((manilaStart(args.to) - manilaStart(args.from)) / DAY_MS) + 1;
    if (span > MAX_DAYS) return null;
    const prevTo = addDays(args.from, -1);
    const prevFrom = addDays(args.from, -span);
    const [rows, before] = await Promise.all([rowsBetween(ctx, me.tenantId, args.from, args.to, args.listingId), rowsBetween(ctx, me.tenantId, prevFrom, prevTo, args.listingId)]);
    const pick = (list: Doc<"trafficDays">[]) => list.slice(0, READ_LIMIT).filter((r) => !args.listingId || r.listingId === args.listingId);
    const current = new Map<string, { kind: TrafficKind; totals: Totals; sources: Record<string, number> }>();
    for (const r of pick(rows)) {
      const entry = current.get(r.listingId) ?? { kind: r.kind, totals: zero(), sources: {} };
      for (const k of KEYS) entry.totals[k] += r[k];
      for (const [s, n] of Object.entries(r.sources)) entry.sources[s] = (entry.sources[s] ?? 0) + n;
      current.set(r.listingId, entry);
    }
    const previous = new Map<string, Totals>();
    for (const r of pick(before)) {
      const t = previous.get(r.listingId) ?? zero();
      for (const k of KEYS) t[k] += r[k];
      previous.set(r.listingId, t);
    }
    const list = [...current.entries()].sort((a, b) => (b[1].totals.views + b[1].totals.bookings * 10) - (a[1].totals.views + a[1].totals.bookings * 10)).slice(0, 300);
    return {
      from: args.from, to: args.to, prevFrom, prevTo,
      truncated: rows.length > READ_LIMIT || before.length > READ_LIMIT,
      rows: await Promise.all(list.map(async ([listingId, e]) => ({
        listingId, kind: e.kind, name: await nameOf(ctx, e.kind, listingId), ...e.totals,
        previous: previous.get(listingId) ?? zero(),
        sources: Object.entries(e.sources).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, views]) => ({ name, views })),
      }))),
    };
  },
});

/** Daily: rows older than about two years are deleted. */
export const purgeOld = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const before = localDate(Date.now() - RETENTION_DAYS.trafficDays * DAY_MS);
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      const old = await ctx.db.query("trafficDays").withIndex("by_tenantId_and_day", (q) => q.eq("tenantId", tenant._id).lt("day", before)).take(500);
      for (const row of old) await ctx.db.delete("trafficDays", row._id);
      // "Sent once" marks of monthly reports older than a year.
      await purgeDailyCounters(ctx, tenant._id, MONTHLY_KEY, localDate(Date.now() - 400 * DAY_MS).slice(0, 7));
    }
    return null;
  },
});

// ───────────────────────── partners' own numbers (G-09) ─────────────────────────

const sum = (rows: Doc<"trafficDays">[]) => {
  const t = zero();
  for (const r of rows) for (const k of KEYS) t[k] += r[k];
  return t;
};

/** The signed-in partner's own traffic: the last 30 days against the 30 before, and where visitors came from. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const partner = await myPartner(ctx, me);
    if (!partner) return null;
    const to = localDate(Date.now());
    const from = addDays(to, -29);
    const listingId = partner.doc._id as string;
    const [rows, before] = await Promise.all([
      rowsBetween(ctx, partner.doc.tenantId, from, to, listingId),
      rowsBetween(ctx, partner.doc.tenantId, addDays(from, -30), addDays(from, -1), listingId),
    ]);
    const sources: Record<string, number> = {};
    for (const r of rows) for (const [s, n] of Object.entries(r.sources)) sources[s] = (sources[s] ?? 0) + n;
    return {
      kind: partner.kind, from, to, ...sum(rows), previous: sum(before),
      sources: Object.entries(sources).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, views]) => ({ name, views })),
    };
  },
});

/** "2026-11" for the month before the given day. */
const previousMonth = (day: string) => {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

/** On the 1st: one short report per partner with an account. Fans out per town and kind, then one run per partner. */
export const monthlyReports = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const month = previousMonth(localDate(Date.now()));
    let queued = 0;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      for (const kind of ["resort", "restaurant", "guide", "driver"] as const) {
        await ctx.scheduler.runAfter(0, internal.traffic.monthlyReportsFor, { tenantId: tenant._id, kind, month });
        queued++;
      }
    }
    return queued;
  },
});

/** One town's partners of one kind: a report run each, spread out (at most 300, well under the scheduling limit). */
export const monthlyReportsFor = internalMutation({
  args: { tenantId: v.id("tenants"), kind: v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"), v.literal("driver")), month: v.string() },
  returns: v.number(),
  handler: async (ctx, { tenantId, kind, month }) => {
    const ids: string[] = kind === "resort"
      ? (await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(300)).filter((r) => r.ownerId).map((r) => r._id)
      : kind === "restaurant"
        ? (await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).take(300)).filter((r) => r.ownerId).map((r) => r._id)
        : kind === "guide"
          ? (await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).take(300)).map((g) => g._id)
          : (await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).take(300)).map((d) => d._id);
    for (const [i, listingId] of ids.entries()) await ctx.scheduler.runAfter(i * 250, internal.traffic.sendMonthly, { kind, listingId, month });
    return ids.length;
  },
});

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTHLY_KEY = "monthly_traffic";
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** One partner's report for a month: a notice in Updates and, inside the email budget, a short email. Once only. */
export const sendMonthly = internalMutation({
  args: { kind: v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"), v.literal("driver")), listingId: v.string(), month: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { kind, listingId, month }) => {
    if (!MONTH.test(month)) return false;
    const doc = await partnerDoc(ctx, kind, listingId);
    const ownerId = doc ? partnerOwner(kind, doc) : null;
    const owner = ownerId ? await ctx.db.get("profiles", ownerId) : null;
    if (!doc || !owner || owner.suspended || owner.tenantId !== doc.tenantId) return false;
    const rows = await ctx.db.query("trafficDays").withIndex("by_listingId_and_day", (q) =>
      q.eq("listingId", listingId).gte("day", `${month}-01`).lte("day", `${month}-31`)).take(40);
    const t = sum(rows.filter((r) => r.tenantId === doc.tenantId));
    const bookings = t.bookings + t.booked;
    // Nothing to tell: no notice, no email.
    if (t.views + t.contacts + t.inquiries + t.shares + bookings === 0) return false;
    // Once per partner and month. The day field starts with the month, so old marks are purged by date (purgeOld).
    if (!(await takeDailySlot(ctx, doc.tenantId, MONTHLY_KEY, `${month}:${listingId}`, 1))) return false;
    const name = await partnerName(ctx, kind, doc);
    const label = `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
    const lines = [
      kind === "driver"
        ? `In ${label}, Kadao brought you ${bookings} ${bookings === 1 ? "ride" : "rides"}${t.bookingValue ? ` worth ${formatPesoExact(t.bookingValue)}` : ""}.`
        : `In ${label}, ${t.visitors} ${t.visitors === 1 ? "person" : "people"} looked at ${name} on Kadao (${t.views} page views), ${t.inquiries} sent an inquiry and ${bookings} booked.`,
      t.shares ? `Guests shared your page ${t.shares} ${t.shares === 1 ? "time" : "times"}.` : "",
    ].filter(Boolean);
    const title = `Your Kadao numbers for ${label}`;
    await addNotification(ctx, { tenantId: doc.tenantId, profileId: owner._id, type: "system", title, body: lines.join(" ") });
    const to = addressOf(owner);
    if (to && !RESERVED.test(to)) {
      const site = (env.SITE_URL ?? "").replace(/\/$/, "");
      const mail = emailBody(title, [...lines, "See the details any time on your dashboard."], site.startsWith("https://") ? { label: "Open your dashboard", url: `${site}/console` } : undefined);
      await sendCountedEmail(ctx, { kind: "report", to, subject: title, ...mail });
    }
    return true;
  },
});
