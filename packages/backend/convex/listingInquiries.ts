import { addDays, clockLabel, dayRange, dayText, leadSource, RETENTION_DAYS } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission, requireProfile, signedInProfile } from "./lib/auth";
import { emailBody, emailBudget, sendCountedEmail } from "./lib/emailBudget";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { canBrowseService } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";
import { phMobile, purgeDailyCounters, takeDailySlot } from "./lib/dailyCounter";
import { spendBotPass } from "./lib/botPass";
import { bumpTraffic } from "./lib/traffic";
import { shownDriver } from "./freePeople";
import { findListing, isPartner } from "./listingLeads";

/**
 * Inquiries for free listings (G-02, decided 2026-12-14). A tourist asks Kadao to pass their details to a
 * resort or restaurant that is not a partner yet. Kadao emails the business at once when it has an email and
 * the budget allows; past 5 a day for one business they go in one end-of-day summary; otherwise an admin
 * forwards it by hand ("Mark sent"). The admins then record whether the guest booked.
 *
 * Kind "driver" (decided 2026-12-17) asks for a ride with a free-listed driver. It is never emailed: staff call the
 * driver, whose number tourists do not see, and it stays out of the traffic report.
 */

const PH_MOBILE = /^(\+639|09)\d{9}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Per mobile number: one inquiry per business a day, three a day in all. */
const MAX_PER_MOBILE_DAY = 3;
/** A town's inquiries in 24 hours: a script cannot flood the table or the admins. */
const MAX_PER_TOWN_DAY = 300;
const SUMMARY_BATCH = 400;

const kindArg = v.union(v.literal("resort"), v.literal("restaurant"), v.literal("driver"));
const SERVICE = { resort: "stays", restaurant: "restaurants", driver: "rides" } as const;
const statusArg = v.union(v.literal("new"), v.literal("sent"), v.literal("booked"), v.literal("no_booking"), v.literal("spam"));
const ASKED = { resort: "a stay at", restaurant: "a table at", driver: "a ride with" } as const;

const text = (s: string | undefined, max: number) => (s ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ").slice(0, max);

function validDate(day: string, today: string) {
  if (!DATE.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return false;
  const ahead = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS;
  return ahead >= 0 && ahead <= 366;
}

/** What the business reads: one inquiry, in plain lines. */
function describe(i: Pick<Doc<"listingInquiries">, "kind" | "name" | "mobile" | "dateFrom" | "dateTo" | "time" | "guests" | "message">) {
  const when = i.kind === "resort"
    ? (i.dateFrom && i.dateTo ? `Stay: ${dayRange(i.dateFrom, i.dateTo)}` : "Stay: dates not set")
    : (i.dateFrom ? `Table: ${dayText(i.dateFrom)}${i.time ? ` at ${clockLabel(i.time)}` : ""}` : "Table: date not set");
  return [`${i.name}, ${i.mobile}`, `${when}, ${i.guests} ${i.guests === 1 ? "guest" : "guests"}`, ...(i.message ? [`"${i.message}"`] : [])];
}

const FOOTER = "Please message or call them directly. If this is not your business, reply to support@kadao.app.";

async function emailBusiness(ctx: MutationCtx, to: string, listingName: string, inquiries: readonly Doc<"listingInquiries">[]) {
  const subject = inquiries.length === 1
    ? `A guest asked about ${listingName} on Kadao`
    : `${inquiries.length} more guests asked about ${listingName} on Kadao today`;
  const lines = inquiries.flatMap((i, n) => [...(inquiries.length > 1 ? [`${n + 1}.`] : []), ...describe(i)]);
  const { text: plain, html } = emailBody(subject, [`A tourist found ${listingName} on Kadao and asked us to pass this on:`, ...lines, FOOTER]);
  return await sendCountedEmail(ctx, { kind: "inquiry", to, subject, text: plain, html });
}

/** A tourist's inquiry for a free listing. Anyone can send one (no account); repeats and bots are ignored. */
export const submit = mutation({
  args: {
    tenantSlug: v.string(),
    kind: kindArg,
    listingId: v.string(),
    name: v.string(),
    mobile: v.string(),
    dateFrom: v.optional(v.string()),
    dateTo: v.optional(v.string()),
    time: v.optional(v.string()),
    guests: v.number(),
    message: v.optional(v.string()),
    consent: v.boolean(),
    /** Hidden field: people leave it empty, bots fill it. */
    website: v.optional(v.string()),
    source: v.optional(v.string()),
    medium: v.optional(v.string()),
  },
  returns: v.object({ ok: v.literal(true), already: v.boolean() }),
  handler: async (ctx, args) => {
    if (!args.consent) throw new ConvexError({ code: "consent_required" });
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", args.tenantSlug)).unique();
    if (!tenant || !(await canBrowseService(ctx, tenant, SERVICE[args.kind]))) throw new ConvexError({ code: "listing_not_found" });
    const driver = args.kind === "driver" && args.listingId.length <= 64 ? await shownDriver(ctx, tenant._id, args.listingId) : null;
    const place = args.kind !== "driver" && args.listingId.length <= 64 ? await findListing(ctx, tenant._id, args.kind, args.listingId) : null;
    const listing = driver ? { kind: "driver" as const, doc: driver } : place;
    if (!listing || (listing.kind === "restaurant" && listing.doc.status !== "approved")) throw new ConvexError({ code: "listing_not_found" });
    // Partners take bookings on Kadao itself.
    if (listing.kind !== "driver" && isPartner(listing)) throw new ConvexError({ code: "not_free_listing" });
    if (args.website?.trim()) return { ok: true as const, already: false };
    await spendBotPass(ctx, "inquiry", args.mobile);

    const now = Date.now();
    const today = localDate(now);
    const name = text(args.name, 80);
    const mobile = phMobile(args.mobile);
    const message = text(args.message, 600);
    const dateFrom = args.dateFrom?.trim() || null;
    const dateTo = listing.kind === "resort" ? args.dateTo?.trim() || null : null;
    const time = listing.kind !== "resort" ? args.time?.trim() || null : null;
    const problems: string[] = [];
    if (name.length < 2) problems.push("name");
    if (!PH_MOBILE.test(mobile)) problems.push("phone");
    if (!Number.isInteger(args.guests) || args.guests < 1 || args.guests > 100) problems.push("guests");
    if (dateFrom && !validDate(dateFrom, today)) problems.push("dateFrom");
    if (dateTo && (!dateFrom || !validDate(dateTo, today) || dateTo <= dateFrom)) problems.push("dateTo");
    if (time && !TIME.test(time)) problems.push("time");
    // Staff cannot ask a driver without knowing when and where.
    if (listing.kind === "driver" && !dateFrom) problems.push("dateFrom");
    if (listing.kind === "driver" && !message) problems.push("destination");
    if (problems.length) throw new ConvexError({ code: "invalid_details", fields: problems });

    const listingId = listing.doc._id as string;
    const mine = await ctx.db.query("listingInquiries").withIndex("by_mobile_and_day", (q) => q.eq("mobile", mobile).eq("day", today)).take(MAX_PER_MOBILE_DAY + 1);
    if (mine.some((i) => i.listingId === listingId)) return { ok: true as const, already: true };
    if (mine.length >= MAX_PER_MOBILE_DAY) throw new ConvexError({ code: "inquiry_limit" });
    if (!(await takeDailySlot(ctx, tenant._id, "inquiries", today, MAX_PER_TOWN_DAY))) throw new ConvexError({ code: "inquiry_town_limit" });
    // A number an admin marked as spam goes straight to Spam, without emails or notices.
    const spam = (await ctx.db.query("listingInquiries").withIndex("by_tenantId_and_mobile_and_status", (q) => q.eq("tenantId", tenant._id).eq("mobile", mobile).eq("status", "spam")).first()) !== null;

    const from = args.source ? leadSource({ source: args.source, medium: args.medium, campaign: null }, null, null) : null;
    // G-10: a signed-in tourist is asked "Did you stay?" the day after the dates (guests have no Updates to ask in).
    const me = await signedInProfile(ctx);
    const asker = me && me.tenantId === tenant._id && !me.suspended ? me._id : null;
    const lastDay = dateTo ?? dateFrom;
    const row = {
      tenantId: tenant._id, kind: listing.kind, listingId, listingName: listing.doc.name, name, mobile, dateFrom, dateTo, time,
      guests: args.guests, message, status: spam ? "spam" as const : "new" as const, sentBy: null, inSummary: false,
      nights: null, amount: null, note: null, source: from?.source ?? null, medium: from?.medium ?? null,
      handledBy: null, handledAt: null, day: today, at: now,
      ...(asker ? { profileId: asker, ...(lastDay && !spam && listing.kind !== "driver" ? { followUpOn: addDays(lastDay, 1) } : {}) } : {}),
    };
    const id = await ctx.db.insert("listingInquiries", row);
    if (spam) return { ok: true as const, already: false };
    if (listing.kind !== "driver") await bumpTraffic(ctx, { tenantId: tenant._id, day: today, kind: listing.kind, listingId }, { inquiries: 1 });

    const to = listing.kind === "driver" ? undefined : listing.doc.businessEmail?.trim();
    if (to) {
      const budget = await emailBudget(ctx);
      const sentToday = (await ctx.db.query("listingInquiries").withIndex("by_listingId_and_day", (q) => q.eq("listingId", listingId).eq("day", today))
        .take(budget.perBusinessDaily + 50)).filter((i) => i.sentBy === "email").length;
      if (sentToday >= budget.perBusinessDaily) {
        await ctx.db.patch("listingInquiries", id, { inSummary: true });
        return { ok: true as const, already: false };
      }
      if (await emailBusiness(ctx, to, listing.doc.name, [{ _id: id, _creationTime: now, ...row }])) {
        await ctx.db.patch("listingInquiries", id, { status: "sent", sentBy: "email" });
        return { ok: true as const, already: false };
      }
    }
    // One notice while inquiries wait, not one per inquiry: a flood of fake ones must not use up the email budget.
    // Inquiries held for a business's end-of-day email are not waiting on an admin, so they do not hold the notice back.
    const waiting = (await ctx.db.query("listingInquiries").withIndex("by_tenantId_and_status_and_at", (q) => q.eq("tenantId", tenant._id).eq("status", "new").gt("at", now - DAY_MS)).take(50))
      .filter((i) => !i.inSummary && (i.kind === "driver") === (listing.kind === "driver"));
    if (waiting.length <= 1) {
      await notifyActiveRoles(ctx, tenant._id, ["admin", "super_admin"], listing.kind === "driver" ? `Ride request for ${listing.doc.name}` : `Inquiry to forward: ${listing.doc.name}`,
        `${name} asked about ${ASKED[listing.kind]} ${listing.doc.name}. ${listing.kind === "driver" ? "Call the driver, then the tourist," : "Pass it on"} from Listing inquiries.`);
    }
    return { ok: true as const, already: false };
  },
});

/** End of day: one email per business with the inquiries over its daily share. What cannot go waits for an admin. */
export const sendSummaries = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const waiting = await ctx.db.query("listingInquiries").withIndex("by_inSummary_and_day", (q) => q.eq("inSummary", true)).take(SUMMARY_BATCH);
    const byListing = new Map<string, Doc<"listingInquiries">[]>();
    for (const i of waiting) byListing.set(i.listingId, [...(byListing.get(i.listingId) ?? []), i]);
    for (const [, group] of byListing) {
      const first = group[0]!;
      const listing = first.kind === "driver" ? null : await findListing(ctx, first.tenantId, first.kind, first.listingId);
      const open = group.filter((i) => i.status === "new");
      const to = listing && !isPartner(listing) ? listing.doc.businessEmail?.trim() : undefined;
      const sent = open.length > 0 && to ? await emailBusiness(ctx, to, first.listingName, open) : false;
      for (const i of group) {
        await ctx.db.patch("listingInquiries", i._id, { inSummary: false, ...(sent && i.status === "new" ? { status: "sent" as const, sentBy: "summary" as const } : {}) });
      }
      if (!sent && open.length > 0) {
        await notifyActiveRoles(ctx, first.tenantId, ["admin", "super_admin"], `Inquiries to forward: ${first.listingName}`,
          `${open.length} ${open.length === 1 ? "inquiry" : "inquiries"} for ${first.listingName} could not be emailed today. Pass them on from Listing inquiries.`);
      }
    }
    return null;
  },
});

// ───────────────────────── admins ─────────────────────────

async function driverOf(ctx: QueryCtx, i: Doc<"listingInquiries">) {
  const id = ctx.db.normalizeId("freePeople", i.listingId);
  const doc = id ? await ctx.db.get("freePeople", id) : null;
  return doc && doc.tenantId === i.tenantId ? doc : null;
}

export const list = query({
  args: { status: statusArg, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await ctx.db.query("listingInquiries")
      .withIndex("by_tenantId_and_status_and_at", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      .order(status === "new" ? "asc" : "desc").paginate({ ...paginationOpts, numItems: Math.min(25, paginationOpts.numItems) });
    return {
      ...result,
      page: await Promise.all(result.page.map(async (i) => ({
        ...i,
        /** Staff call the driver themselves. Null once the driver is no longer listed. */
        driverPhone: i.kind === "driver" ? (await driverOf(ctx, i))?.contacts.phone ?? null : null,
        handledByName: i.handledBy ? (await ctx.db.get("profiles", i.handledBy))?.name ?? null : null,
      }))),
    };
  },
});

export const newCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    return (await ctx.db.query("listingInquiries").withIndex("by_tenantId_and_status_and_at", (q) => q.eq("tenantId", me.tenantId).eq("status", "new")).take(100)).length;
  },
});

/** The admin records what happened: passed on by hand, booked (with nights and amount), no booking, or spam. */
export const update = mutation({
  args: {
    inquiryId: v.id("listingInquiries"),
    status: statusArg,
    nights: v.optional(v.union(v.number(), v.null())),
    /** Centavos. */
    amount: v.optional(v.union(v.number(), v.null())),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const inquiry = await ctx.db.get("listingInquiries", args.inquiryId);
    if (!inquiry || inquiry.tenantId !== me.tenantId) throw new ConvexError({ code: "inquiry_not_found" });
    const nights = args.nights ?? null;
    const amount = args.amount ?? null;
    if (nights !== null && (!Number.isInteger(nights) || nights < 1 || nights > 365)) throw new ConvexError({ code: "invalid_details", fields: ["nights"] });
    if (amount !== null && (!Number.isInteger(amount) || amount < 0 || amount > 100_000_000)) throw new ConvexError({ code: "invalid_details", fields: ["amount"] });
    const booked = args.status === "booked";
    // The traffic report counts what the admins recorded, on the inquiry's day (G-07).
    const was = { inquiries: inquiry.status === "spam" ? 0 : 1, booked: inquiry.status === "booked" ? 1 : 0, bookedValue: inquiry.status === "booked" ? inquiry.amount ?? 0 : 0 };
    const now = { inquiries: args.status === "spam" ? 0 : 1, booked: booked ? 1 : 0, bookedValue: booked ? amount ?? 0 : 0 };
    if (inquiry.kind !== "driver") await bumpTraffic(ctx, { tenantId: inquiry.tenantId, day: inquiry.day, kind: inquiry.kind, listingId: inquiry.listingId },
      { inquiries: now.inquiries - was.inquiries, booked: now.booked - was.booked, bookedValue: now.bookedValue - was.bookedValue });
    const passedOn = inquiry.sentBy ?? (args.status === "new" || args.status === "spam" ? null : "admin" as const);
    await ctx.db.patch("listingInquiries", inquiry._id, {
      status: args.status, sentBy: passedOn, inSummary: args.status === "new" ? inquiry.inSummary : false,
      nights: booked ? nights : null, amount: booked ? amount : null,
      ...(args.note !== undefined ? { note: args.note.trim().slice(0, 1000) || null } : {}),
      handledBy: me._id, handledAt: Date.now(),
    });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "inquiry.updated", entity: "listingInquiries", entityId: inquiry._id, detail: args.status });
    return null;
  },
});

/** Daily: inquiries older than 180 days are deleted (privacy). */
export const purgeOld = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const before = Date.now() - RETENTION_DAYS.listingInquiries * DAY_MS;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      const old = await ctx.db.query("listingInquiries").withIndex("by_tenantId_and_at", (q) => q.eq("tenantId", tenant._id).lt("at", before)).take(500);
      for (const row of old) await ctx.db.delete("listingInquiries", row._id);
      await purgeDailyCounters(ctx, tenant._id, "inquiries", localDate(Date.now() - DAY_MS));
    }
    return null;
  },
});

// ───────────────────────── "Did you stay?" (G-10) ─────────────────────────

const OPEN = new Set(["new", "sent"]);

/** Daily: a day after an inquiry's dates, ask the tourist who sent it whether they stayed (or ate) there. */
export const askDidYouStay = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const today = localDate(Date.now());
    const due = await ctx.db.query("listingInquiries").withIndex("by_followUpOn", (q) => q.gte("followUpOn", "0").lte("followUpOn", today)).take(200);
    let asked = 0;
    for (const i of due) {
      await ctx.db.patch("listingInquiries", i._id, { followUpOn: undefined });
      // Already decided by an admin, or nobody to ask: nothing to ask.
      if (!i.profileId || !OPEN.has(i.status)) continue;
      const profile = await ctx.db.get("profiles", i.profileId);
      if (!profile || profile.suspended) continue;
      const stay = i.kind === "resort";
      await addNotification(ctx, {
        tenantId: i.tenantId, profileId: i.profileId, type: "booking", stayCheck: i._id,
        title: stay ? `Did you stay at ${i.listingName}?` : `Did you eat at ${i.listingName}?`,
        body: "Tell us in one tap. It helps Kadao know which places guests like.",
      });
      asked++;
    }
    return asked;
  },
});

/** The question on a notice: the place and the tourist's answer so far. Null when it is not theirs. */
export const stayQuestion = query({
  args: { inquiryId: v.id("listingInquiries") },
  handler: async (ctx, { inquiryId }) => {
    const me = await requireProfile(ctx);
    const i = await ctx.db.get("listingInquiries", inquiryId);
    if (!i || i.profileId !== me._id) return null;
    return { kind: i.kind, listingName: i.listingName, answer: i.touristSaid ?? null };
  },
});

/**
 * The tourist answers. Yes marks the inquiry Booked (unconfirmed until an admin reviews it), No marks Didn't book.
 * Once an admin decided, the answer is only kept as a note to them.
 */
export const answerStay = mutation({
  args: { inquiryId: v.id("listingInquiries"), stayed: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { inquiryId, stayed }) => {
    const me = await requireProfile(ctx);
    const i = await ctx.db.get("listingInquiries", inquiryId);
    if (!i || i.profileId !== me._id) throw new ConvexError({ code: "inquiry_not_found" });
    if (i.touristSaid) throw new ConvexError({ code: "already_answered" });
    const touristSaid = stayed ? "stayed" as const : "did_not_stay" as const;
    if (!OPEN.has(i.status)) {
      await ctx.db.patch("listingInquiries", i._id, { touristSaid });
      return null;
    }
    await ctx.db.patch("listingInquiries", i._id, { touristSaid, status: stayed ? "booked" : "no_booking", followUpOn: undefined });
    if (stayed && i.kind !== "driver") await bumpTraffic(ctx, { tenantId: i.tenantId, day: i.day, kind: i.kind, listingId: i.listingId }, { booked: 1 });
    return null;
  },
});
