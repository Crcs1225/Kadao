import { dayText, EXTRA_PAPER_LABEL, EXTRA_PAPERS, type ExtraPaper, permitNoticeDue, type TrustedKind } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission, requireProfile } from "./lib/auth";
import { notifyBooking } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { privateMediaUrl } from "./lib/privateMedia";
import { canBrowseService, tenantBySlug } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";
import { myPartner, partnerDoc, partnerName, partnerOwner, partnerVerified, refreshTrusted, trustedNow } from "./lib/trust";
import { requireNotAboutMe } from "./lib/town";
import { attachOwnedUpload } from "./media";

/**
 * Kadao Trusted (G-08, decided 2026-12-14): Verified plus 2 approved extra papers not expired. Partners upload them on
 * their dashboard (drivers show them to an admin, who records them); admins accept or reject. Gold badge, first in
 * lists and "Recommended by Kadao". Back to Verified on its own when fewer than 2 are valid.
 */

const MAX_BYTES = 10 * 1024 * 1024;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Accreditations run up to 3 years; 5 leaves room and still catches a typo like 2207. */
const MAX_YEARS = 5;
/** Trusted partners of one kind the recommendations look at. */
const MAX_SCAN = 60;
const kindArg = v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"), v.literal("driver"));
const paperArg = v.union(
  v.literal("dot_accreditation"), v.literal("dti_sec"), v.literal("bir_2303"), v.literal("fire_safety"), v.literal("sanitary_permit"),
  v.literal("first_aid"), v.literal("nbi_clearance"), v.literal("nbi_police_clearance"), v.literal("marina_papers"),
);

const validExpiry = (day: string) => DATE.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) &&
  day >= localDate(Date.now()) && day <= localDate(Date.now() + MAX_YEARS * 366 * DAY_MS);

function allowedPaper(kind: TrustedKind, paper: ExtraPaper) {
  if (!EXTRA_PAPERS[kind].includes(paper)) throw new ConvexError({ code: "paper_not_for_partner" });
}

async function deleteFile(ctx: MutationCtx, id: Id<"_storage"> | undefined) {
  if (id && (await ctx.db.system.get("_storage", id))) await ctx.storage.delete(id);
}

async function deletePaper(ctx: MutationCtx, row: Doc<"partnerPapers">) {
  await deleteFile(ctx, row.fileId);
  await ctx.db.delete("partnerPapers", row._id);
}

/** After an approval: one approved copy per paper stays, the one that runs longest (an older upload never cuts it short). */
async function keepNewest(ctx: MutationCtx, row: Doc<"partnerPapers">) {
  const same = (await ctx.db.query("partnerPapers").withIndex("by_listingId_and_status", (q) => q.eq("listingId", row.listingId).eq("status", "approved")).take(50))
    .filter((p) => p.paper === row.paper);
  const keep = same.reduce((best, p) => (p.expiresOn > best.expiresOn || (p.expiresOn === best.expiresOn && p._id === row._id) ? p : best), row);
  for (const old of same) if (old._id !== keep._id) await deletePaper(ctx, old);
}

const present = async (ctx: QueryCtx, row: Doc<"partnerPapers">) => ({
  _id: row._id, paper: row.paper, label: EXTRA_PAPER_LABEL[row.paper], expiresOn: row.expiresOn, status: row.status, note: row.note ?? null,
  sentAt: row.sentAt, recorded: !row.fileId, fileUrl: row.fileId ? await privateMediaUrl(ctx, row.fileId) : null,
});

// ───────────────────────── partner ─────────────────────────

/** The signed-in partner's extra papers, which ones count, and whether it is Trusted. Null for other roles. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const partner = await myPartner(ctx, me);
    if (!partner) return null;
    const today = localDate(Date.now());
    const rows = await ctx.db.query("partnerPapers").withIndex("by_listingId_and_status", (q) => q.eq("listingId", partner.doc._id)).take(60);
    return {
      kind: partner.kind,
      verified: partnerVerified(partner.kind, partner.doc, today),
      trusted: trustedNow(partner.kind, partner.doc, today),
      trustedUntil: partner.doc.trustedUntil ?? null,
      papers: EXTRA_PAPERS[partner.kind].map((paper) => ({ paper, label: EXTRA_PAPER_LABEL[paper] })),
      // Drivers and boat operators show their papers to an admin in person.
      canUpload: partner.kind !== "driver",
      rows: await Promise.all(rows.sort((a, b) => b.sentAt - a.sentAt).map((row) => present(ctx, row))),
    };
  },
});

/** Send an extra paper (photo or PDF) with its expiry date. Replaces a copy of the same paper still waiting. */
export const submit = mutation({
  args: { paper: paperArg, fileId: v.id("_storage"), expiresOn: v.string() },
  returns: v.id("partnerPapers"),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const partner = await myPartner(ctx, me);
    if (!partner || partner.kind === "driver") throw new ConvexError({ code: "forbidden" });
    allowedPaper(partner.kind, args.paper);
    const meta = await ctx.db.system.get("_storage", args.fileId);
    const type = meta?.contentType ?? "";
    if (!meta || meta.size > MAX_BYTES || !(type.startsWith("image/") || type === "application/pdf")) throw new ConvexError({ code: "invalid_permit_file" });
    if (!validExpiry(args.expiresOn)) throw new ConvexError({ code: "invalid_paper_expiry" });
    await attachOwnedUpload(ctx, args.fileId, me._id, "trust_paper");
    const listingId = partner.doc._id as string;
    const waiting = await ctx.db.query("partnerPapers").withIndex("by_listingId_and_status", (q) => q.eq("listingId", listingId).eq("status", "submitted")).take(50);
    const rejected = await ctx.db.query("partnerPapers").withIndex("by_listingId_and_status", (q) => q.eq("listingId", listingId).eq("status", "rejected")).take(50);
    for (const old of [...waiting, ...rejected]) if (old.paper === args.paper) await deletePaper(ctx, old);
    if (waiting.length + rejected.length >= 40) throw new ConvexError({ code: "too_many_papers" });
    const id = await ctx.db.insert("partnerPapers", {
      tenantId: partner.doc.tenantId, kind: partner.kind, listingId, paper: args.paper, fileId: args.fileId, expiresOn: args.expiresOn,
      status: "submitted", sentBy: me._id, sentAt: Date.now(),
    });
    const name = await partnerName(ctx, partner.kind, partner.doc);
    await notifyActiveRoles(ctx, partner.doc.tenantId, ["admin", "super_admin"], `${EXTRA_PAPER_LABEL[args.paper]} to check`, `${name} sent a ${EXTRA_PAPER_LABEL[args.paper]} valid until ${dayText(args.expiresOn, true)}. Check it on Kadao Trusted.`);
    await audit(ctx, { tenantId: partner.doc.tenantId, actorId: me._id, action: "trust.paper_submitted", entity: "partnerPapers", entityId: id, detail: `${args.paper} until ${args.expiresOn}` });
    return id;
  },
});

/** The partner takes back one of its papers (waiting, rejected or approved). */
export const remove = mutation({
  args: { paperId: v.id("partnerPapers") },
  returns: v.null(),
  handler: async (ctx, { paperId }) => {
    const me = await requireProfile(ctx);
    const partner = await myPartner(ctx, me);
    const row = await ctx.db.get("partnerPapers", paperId);
    if (!partner || !row || row.listingId !== partner.doc._id) throw new ConvexError({ code: "paper_not_found" });
    await deletePaper(ctx, row);
    await refreshTrusted(ctx, row.kind, row.listingId);
    await audit(ctx, { tenantId: row.tenantId, actorId: me._id, action: "trust.paper_removed", entity: "partnerPapers", entityId: row._id, detail: `${row.paper} (by the partner)` });
    return null;
  },
});

// ───────────────────────── admin ─────────────────────────

/** Papers waiting for an admin, with whose they are. */
export const queue = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = await ctx.db.query("partnerPapers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "submitted")).take(100);
    return await Promise.all(rows.map(async (row) => {
      const doc = await partnerDoc(ctx, row.kind, row.listingId);
      return { ...(await present(ctx, row)), kind: row.kind, listingId: row.listingId, name: doc ? await partnerName(ctx, row.kind, doc) : "Removed" };
    }));
  },
});

/** Approved papers in town, per partner, with whether each partner is Trusted today. */
export const approved = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const today = localDate(Date.now());
    const rows = await ctx.db.query("partnerPapers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).take(500);
    const byListing = new Map<string, Doc<"partnerPapers">[]>();
    for (const row of rows) byListing.set(row.listingId, [...(byListing.get(row.listingId) ?? []), row]);
    const out = [];
    for (const [listingId, papers] of byListing) {
      const kind = papers[0]!.kind;
      const doc = await partnerDoc(ctx, kind, listingId);
      if (!doc) continue;
      out.push({
        listingId, kind, name: await partnerName(ctx, kind, doc), verified: partnerVerified(kind, doc, today), trusted: trustedNow(kind, doc, today),
        papers: papers.map((p) => ({ _id: p._id, label: EXTRA_PAPER_LABEL[p.paper], expiresOn: p.expiresOn, recorded: !p.fileId })),
      });
    }
    return out.sort((a, b) => Number(b.trusted) - Number(a.trusted) || a.name.localeCompare(b.name));
  },
});

/** Partners of one kind an admin can record a paper for. */
export const partners = query({
  args: { kind: kindArg },
  returns: v.array(v.object({ id: v.string(), name: v.string() })),
  handler: async (ctx, { kind }) => {
    const me = await requirePermission(ctx, "verification:manage");
    let docs: { id: string; doc: Parameters<typeof partnerName>[2] }[] = [];
    if (kind === "resort") {
      docs = (await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(300)).filter((r) => r.ownerId !== null).map((doc) => ({ id: doc._id, doc }));
    } else if (kind === "restaurant") {
      docs = (await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).take(300)).filter((r) => r.ownerId !== null).map((doc) => ({ id: doc._id, doc }));
    } else if (kind === "guide") {
      docs = (await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).take(300)).map((doc) => ({ id: doc._id, doc }));
    } else {
      docs = (await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).take(300)).map((doc) => ({ id: doc._id, doc }));
    }
    const rows = await Promise.all(docs.map(async ({ id, doc }) => ({ id, name: await partnerName(ctx, kind, doc) })));
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Accept (counts toward Trusted until its expiry) or reject with a note the partner sees. */
export const decide = mutation({
  args: { paperId: v.id("partnerPapers"), accept: v.boolean(), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const row = await ctx.db.get("partnerPapers", args.paperId);
    if (!row || row.tenantId !== me.tenantId || row.status !== "submitted") throw new ConvexError({ code: "permit_not_waiting" });
    const doc = await partnerDoc(ctx, row.kind, row.listingId);
    const owner = doc ? partnerOwner(row.kind, doc) : null;
    requireNotAboutMe(me, owner);
    const label = EXTRA_PAPER_LABEL[row.paper];
    if (args.accept) {
      if (row.expiresOn < localDate(Date.now())) throw new ConvexError({ code: "permit_upload_expired" });
      await ctx.db.patch("partnerPapers", row._id, { status: "approved", decidedBy: me._id, note: undefined });
      await keepNewest(ctx, row);
      await refreshTrusted(ctx, row.kind, row.listingId);
      const trusted = doc ? trustedNow(row.kind, (await partnerDoc(ctx, row.kind, row.listingId))!, localDate(Date.now())) : false;
      // keepNewest may have kept an older copy that runs longer than this one.
      const kept = (await ctx.db.get("partnerPapers", row._id)) !== null;
      await notifyBooking(ctx, row.tenantId, owner, `${label} accepted`, trusted ? "You are Kadao Trusted: guests see the gold badge and Kadao recommends you."
        : kept ? `It counts toward Kadao Trusted until ${dayText(row.expiresOn, true)}.` : "Kadao kept the copy you sent before: it is valid for longer.");
    } else {
      const note = (args.note ?? "").trim();
      if (note.length < 3 || note.length > 300) throw new ConvexError({ code: "invalid_reason" });
      await ctx.db.patch("partnerPapers", row._id, { status: "rejected", decidedBy: me._id, note });
      await notifyBooking(ctx, row.tenantId, owner, `${label} not accepted`, `${note} Send a clear copy of the current paper from your dashboard.`);
    }
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: args.accept ? "trust.paper_accepted" : "trust.paper_rejected", entity: "partnerPapers", entityId: row._id, detail: `${row.paper} until ${row.expiresOn}` });
    return null;
  },
});

/** The admin saw the paper in person (drivers, or a partner without a phone camera): on file without an upload. */
export const record = mutation({
  args: { kind: kindArg, listingId: v.string(), paper: paperArg, expiresOn: v.string() },
  returns: v.id("partnerPapers"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    allowedPaper(args.kind, args.paper);
    const doc = await partnerDoc(ctx, args.kind, args.listingId);
    if (!doc || doc.tenantId !== me.tenantId) throw new ConvexError({ code: "listing_not_found" });
    requireNotAboutMe(me, partnerOwner(args.kind, doc));
    if (!validExpiry(args.expiresOn)) throw new ConvexError({ code: "invalid_paper_expiry" });
    const id = await ctx.db.insert("partnerPapers", {
      tenantId: me.tenantId, kind: args.kind, listingId: doc._id, paper: args.paper, expiresOn: args.expiresOn, status: "approved", sentBy: me._id, sentAt: Date.now(), decidedBy: me._id,
    });
    await keepNewest(ctx, (await ctx.db.get("partnerPapers", id))!);
    await refreshTrusted(ctx, args.kind, doc._id);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "trust.paper_recorded", entity: "partnerPapers", entityId: id, detail: `${args.paper} until ${args.expiresOn}` });
    return id;
  },
});

/** The admin takes a paper off (wrong, or no longer valid). */
export const adminRemove = mutation({
  args: { paperId: v.id("partnerPapers") },
  returns: v.null(),
  handler: async (ctx, { paperId }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const row = await ctx.db.get("partnerPapers", paperId);
    if (!row || row.tenantId !== me.tenantId) throw new ConvexError({ code: "paper_not_found" });
    await deletePaper(ctx, row);
    await refreshTrusted(ctx, row.kind, row.listingId);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "trust.paper_removed", entity: "partnerPapers", entityId: row._id, detail: row.paper });
    return null;
  },
});

// ───────────────────────── public ─────────────────────────

/**
 * "Recommended by Kadao" (home and Discover): Trusted stays, restaurants and guides, up to 6. Reads only partners whose
 * papers still cover today (by index), so a busy town costs a handful of reads, not every listing.
 */
export const recommended = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    const today = localDate(Date.now());
    const out: { kind: "resort" | "restaurant" | "guide"; id: string; name: string; detail: string }[] = [];
    const ownerActive = async (id: Id<"profiles"> | null) => {
      const p = id ? await ctx.db.get("profiles", id) : null;
      return p !== null && !p.suspended && p.tenantId === tenant._id;
    };
    if (await canBrowseService(ctx, tenant, "stays")) {
      for (const r of await ctx.db.query("resorts").withIndex("by_tenantId_and_trustedUntil", (q) => q.eq("tenantId", tenant._id).gte("trustedUntil", today)).take(MAX_SCAN)) {
        if (trustedNow("resort", r, today) && await ownerActive(r.ownerId)) out.push({ kind: "resort", id: r._id, name: r.name, detail: r.stayType === "hotel" ? "Hotel" : r.stayType === "transient" ? "Transient house" : "Resort" });
      }
    }
    if (await canBrowseService(ctx, tenant, "restaurants")) {
      for (const r of await ctx.db.query("restaurants").withIndex("by_tenantId_and_trustedUntil", (q) => q.eq("tenantId", tenant._id).gte("trustedUntil", today)).take(MAX_SCAN)) {
        if (r.status === "approved" && trustedNow("restaurant", r, today) && await ownerActive(r.ownerId)) out.push({ kind: "restaurant", id: r._id, name: r.name, detail: r.cuisine });
      }
    }
    if (await canBrowseService(ctx, tenant, "guides")) {
      for (const g of await ctx.db.query("guides").withIndex("by_tenantId_and_trustedUntil", (q) => q.eq("tenantId", tenant._id).gte("trustedUntil", today)).take(MAX_SCAN)) {
        if (!g.visible || !trustedNow("guide", g, today) || !(await ownerActive(g.profileId))) continue;
        const p = (await ctx.db.get("profiles", g.profileId))!;
        if (!p.roles.includes("guide")) continue;
        out.push({ kind: "guide", id: g._id, name: p.name, detail: g.specialties[0] ?? "Local guide" });
      }
    }
    // A different mix each day, the same all day (no flicker between visits).
    const seed = Number(today.replace(/-/g, ""));
    return out.map((item, i) => ({ item, key: (seed * 31 + i * 17) % 97 })).sort((a, b) => a.key - b.key).slice(0, 6).map(({ item }) => item);
  },
});

// ───────────────────────── daily reminders ─────────────────────────

/** Daily: remind 30, 7 and 1 days before an approved paper expires, and when it lapsed (Trusted may end). */
export const remindExpiring = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const today = localDate(Date.now());
    const rows = await ctx.db.query("partnerPapers").withIndex("by_status_and_expiresOn", (q) =>
      q.eq("status", "approved").gte("expiresOn", localDate(Date.now() - 2 * DAY_MS)).lte("expiresOn", localDate(Date.now() + 31 * DAY_MS))).take(500);
    let sent = 0;
    for (const row of rows) {
      const due = permitNoticeDue(row.expiresOn, today);
      const key = `${row.expiresOn}:${due}`;
      if (due === null || row.notice === key) continue;
      const doc = await partnerDoc(ctx, row.kind, row.listingId);
      const label = EXTRA_PAPER_LABEL[row.paper];
      const ownerId = doc ? partnerOwner(row.kind, doc) : null;
      const owner = ownerId ? await ctx.db.get("profiles", ownerId) : null;
      if (doc && owner && !owner.suspended && !owner.deletedAt) {
        const [title, body] = due === "expired"
          ? [`${label} expired`, `It expired on ${dayText(row.expiresOn, true)}. Send the renewed one to stay Kadao Trusted.`]
          : [`${label} expires in ${due} ${due === 1 ? "day" : "days"}`, `It counts toward Kadao Trusted until ${dayText(row.expiresOn, true)}. Send the renewed one from your dashboard.`];
        await notifyBooking(ctx, row.tenantId, partnerOwner(row.kind, doc), title, body);
      }
      await ctx.db.patch("partnerPapers", row._id, { notice: key });
      sent++;
    }
    // Papers 60 days past their date count for nothing: delete them and their files (they hold personal data).
    const stale = localDate(Date.now() - 60 * DAY_MS);
    for (const status of ["approved", "submitted", "rejected"] as const) {
      for (const row of await ctx.db.query("partnerPapers").withIndex("by_status_and_expiresOn", (q) => q.eq("status", status).lt("expiresOn", stale)).take(200)) {
        if (row.fileId) await ctx.storage.delete(row.fileId);
        await ctx.db.delete("partnerPapers", row._id);
      }
    }
    return sent;
  },
});
