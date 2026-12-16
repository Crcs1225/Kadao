import { checkPartnerForm, parsePesos, PARTNER_FORMS, partnerSpecialties, type PartnerKind } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { optionalProfile, requirePermission, requireProfile } from "./lib/auth";
import { VEHICLE_DESCRIPTION } from "./lib/driverDetails";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { validatePersonalDetails } from "./lib/personalDetails";
import { privateMediaUrl } from "./lib/privateMedia";
import { localDate } from "./lib/time";
import { createUsernameAccount } from "./lib/usernameAccount";
import { assertNoOpenInvite, sameName } from "./listingAdmin";
import { attachOwnedUpload } from "./media";
import { partnerKind } from "./schema";
import { requireInTown } from "./lib/town";

/**
 * Applying to work with Kadao (owner, 2026-12-10). Anyone signed in fills in the form for a driver, guide,
 * resort or restaurant (packages/core partners.ts) with photos of their papers. An admin checks them and
 * approves, which gives the account the role and its record, or declines with a reason. Admins can also make
 * the account and fill in the form for someone who came to them in person.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Papers and answers of an application that was not approved are deleted after this (privacy.md). */
const KEEP_CLOSED_DAYS = 30;
const MAX_PER_MONTH = 5;
const files = v.array(v.object({ key: v.string(), fileId: v.id("_storage") }));
type Values = Record<string, string>;

function cleanValues(kind: PartnerKind, values: Values) {
  const checked = checkPartnerForm(kind, values, localDate(Date.now()));
  if (!checked.ok) throw new ConvexError({ code: "invalid_application", problems: checked.problems });
  return checked.values;
}

const ownRecord = {
  driver: (ctx: QueryCtx, p: Id<"profiles">) => ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", p)).unique(),
  guide: (ctx: QueryCtx, p: Id<"profiles">) => ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", p)).unique(),
};

/** Already this kind of partner (or waiting in the older sign-up, or suspended): an application would change nothing. */
async function isPartner(ctx: QueryCtx, me: Doc<"profiles">, kind: PartnerKind) {
  if (kind === "driver" || kind === "guide") {
    const record = await ownRecord[kind](ctx, me._id);
    return record !== null && record.status !== "rejected";
  }
  if (kind === "resort") return (await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first()) !== null;
  return (await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first()) !== null;
}

const applicationsOf = (ctx: QueryCtx, profileId: Id<"profiles">) =>
  ctx.db.query("partnerApplications").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).order("desc").take(50);

async function deleteFiles(ctx: MutationCtx, a: Doc<"partnerApplications">) {
  for (const f of a.files) await ctx.storage.delete(f.fileId);
}

// ───────────────────────── the applicant ─────────────────────────

/** For each kind: whether the signed-in person already is one, and their latest application. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return null;
    const rows = await applicationsOf(ctx, me._id);
    const kinds = [];
    for (const kind of Object.keys(PARTNER_FORMS) as PartnerKind[]) {
      const last = rows.find((r) => r.kind === kind && r.status !== "withdrawn");
      kinds.push({
        kind, partner: await isPartner(ctx, me, kind),
        application: last ? { _id: last._id, status: last.status, at: last._creationTime, note: last.note ?? null, values: last.status === "rejected" ? last.values : null } : null,
      });
    }
    return { phone: me.phone, hasPhoto: me.photoId !== undefined, kinds };
  },
});

export const apply = mutation({
  args: { kind: partnerKind, values: v.record(v.string(), v.string()), files, acceptTerms: v.literal(true) },
  returns: v.id("partnerApplications"),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const form = PARTNER_FORMS[args.kind];
    if (await isPartner(ctx, me, args.kind)) throw new ConvexError({ code: "already_partner" });
    const recent = await applicationsOf(ctx, me._id);
    if (recent.some((r) => r.kind === args.kind && r.status === "submitted")) throw new ConvexError({ code: "application_open" });
    if (recent.filter((r) => r._creationTime > Date.now() - 30 * DAY_MS).length >= MAX_PER_MONTH) throw new ConvexError({ code: "too_many_applications" });
    // Kadao calls the applicant, and passengers must recognise who picks them up.
    if (!me.phone) throw new ConvexError({ code: "application_needs_phone" });
    if (form.needsPhoto && !me.photoId) throw new ConvexError({ code: "application_needs_photo" });
    const values = cleanValues(args.kind, args.values);
    const sent = args.files.map((f) => f.key);
    if (new Set(sent).size !== sent.length || sent.some((key) => !form.files.some((f) => f.key === key)) || form.files.some((f) => !f.optional && !sent.includes(f.key))) throw new ConvexError({ code: "application_needs_papers" });
    for (const f of args.files) await attachOwnedUpload(ctx, f.fileId, me._id, "partner_paper");
    const id = await ctx.db.insert("partnerApplications", { tenantId: me.tenantId, profileId: me._id, kind: args.kind, status: "submitted", values, files: args.files });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "partner.applied", entity: "partnerApplications", entityId: id, detail: args.kind });
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], `${form.title} application`, `${me.name} applied. Check their papers in Applications.`);
    return id;
  },
});

export const withdraw = mutation({
  args: { applicationId: v.id("partnerApplications") },
  returns: v.null(),
  handler: async (ctx, { applicationId }) => {
    const me = await requireProfile(ctx);
    const a = await ctx.db.get("partnerApplications", applicationId);
    if (!a || a.profileId !== me._id) throw new ConvexError({ code: "application_not_found" });
    if (a.status !== "submitted") throw new ConvexError({ code: "application_closed" });
    // Nobody needs the papers any more. The row stays a while so the monthly limit counts it.
    await deleteFiles(ctx, a);
    await ctx.db.patch("partnerApplications", a._id, { status: "withdrawn", values: {}, files: [], decidedAt: Date.now() });
    return null;
  },
});

// ───────────────────────── admins ─────────────────────────

export const openCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    return (await ctx.db.query("partnerApplications").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "submitted")).take(100)).length;
  },
});

/** Applications by status: waiting ones oldest first. The papers are short-lived private links. */
export const page = query({
  args: { status: v.union(v.literal("submitted"), v.literal("approved"), v.literal("rejected")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await ctx.db.query("partnerApplications").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      .order(status === "submitted" ? "asc" : "desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 30) });
    return {
      ...result,
      page: await Promise.all(result.page.map(async (a) => {
        const p = await ctx.db.get("profiles", a.profileId);
        const by = a.decidedBy ? await ctx.db.get("profiles", a.decidedBy) : null;
        return {
          _id: a._id, kind: a.kind, status: a.status, at: a._creationTime, values: a.values, note: a.note ?? null,
          byStaff: a.byStaff ?? false, decidedAt: a.decidedAt ?? null, decidedBy: by?.name ?? null, own: a.profileId === me._id,
          applicant: { name: p?.name ?? "Deleted account", username: p?.username ?? "", phone: p?.phone ?? null, photoUrl: p?.photoId ? await ctx.storage.getUrl(p.photoId) : null },
          files: await Promise.all(a.files.map(async (f) => {
            const meta = await ctx.db.system.get("_storage", f.fileId);
            return { key: f.key, pdf: meta?.contentType === "application/pdf", url: await privateMediaUrl(ctx, f.fileId) };
          })),
        };
      })),
    };
  },
});

/**
 * The free listing (no owner) with this name, which the approved business takes over with its photos, pin and reports.
 * A second listing with the name of an owned one is refused, as when staff add listings.
 */
async function listingToClaim(ctx: QueryCtx, tenantId: Id<"tenants">, kind: "resort" | "restaurant", name: string) {
  const rows = kind === "resort"
    ? (await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(1000)).map((doc) => ({ kind: "resort" as const, doc }))
    : (await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId)).take(1000)).map((doc) => ({ kind: "restaurant" as const, doc }));
  const same = rows.filter((l) => sameName(l.doc.name, name));
  if (same.some((l) => l.doc.ownerId !== null)) throw new ConvexError({ code: "listing_name_taken" });
  if (!same[0]) return null;
  await assertNoOpenInvite(ctx, same[0]);
  return same[0].doc._id as string;
}

/**
 * Give the account its role and record. `papers`: what they sent, or null when the admin saw the originals. A permit or
 * certificate without its paper counts for nothing yet. Returns the papers that stay with the application.
 */
async function makePartner(ctx: MutationCtx, admin: Doc<"profiles">, person: Doc<"profiles">, kind: PartnerKind, values: Values, sentPapers: Doc<"partnerApplications">["files"] | null) {
  const papers = sentPapers ?? [];
  const seen = (key: string) => sentPapers === null || papers.some((f) => f.key === key);
  const tenantId = person.tenantId;
  const now = Date.now();
  let moved: string[] = [];
  if (kind === "driver") {
    const seats = Number(values.seats);
    const record = {
      licenseNo: values.licenseNo!.toUpperCase(), registrationNo: values.registrationNo!.toUpperCase(), plate: values.plate!.toUpperCase(), seats,
      vehicle: "tricycle" as const, vehicleDescription: VEHICLE_DESCRIPTION.tricycle, termsAcceptedAt: now, status: "approved" as const,
      papers: { licenseExpiresOn: values.licenseExpiresOn!, registrationExpiresOn: values.registrationExpiresOn!, checkedBy: admin._id, checkedAt: now },
    };
    const old = await ownRecord.driver(ctx, person._id);
    if (old) await ctx.db.patch("drivers", old._id, record);
    else await ctx.db.insert("drivers", { tenantId, profileId: person._id, ...record, hasSmartphone: true, yearsActive: 0, rating: 0, ratingCount: 0, tripCount: 0 });
  } else if (kind === "guide") {
    const certificate = values.certificateNo && values.certificateExpiresOn ? { number: values.certificateNo, expiresOn: values.certificateExpiresOn } : null;
    const record = {
      bio: values.bio!, specialties: partnerSpecialties(values.specialties), certificate, certificateUnchecked: certificate && !seen("certificate") ? true : undefined,
      status: "approved" as const, rates: { hourly: parsePesos(values.hourlyRate)!, photoAddOn: null, fullDayPackage: null }, visible: true,
    };
    const old = await ownRecord.guide(ctx, person._id);
    if (old) await ctx.db.patch("guides", old._id, record);
    else await ctx.db.insert("guides", { tenantId, profileId: person._id, ...record, rating: 0, ratingCount: 0, toursServed: 0 });
  } else if (kind === "resort") {
    const file = values.permitExpiresOn ? papers.find((f) => f.key === "permit") : undefined;
    moved = file ? ["permit"] : [];
    const record = {
      ownerId: person._id, name: values.name!, description: `${values.description!}\n\nAddress: ${values.address!}`, stayType: values.stayType as "resort" | "hotel" | "transient",
      ...(values.permitExpiresOn && seen("permit") ? { permit: { status: "on_file" as const, expiresOn: values.permitExpiresOn } } : {}), ...(file ? { permitFileId: file.fileId } : {}),
    };
    const free = await listingToClaim(ctx, tenantId, "resort", record.name);
    if (free) await ctx.db.patch("resorts", free as Id<"resorts">, record);
    else await ctx.db.insert("resorts", { tenantId, rating: 0, ratingCount: 0, permit: null, ...record });
  } else {
    // The admin checked the permit with the application: it counts as the paper on file (G-06).
    const file = values.permitExpiresOn ? papers.find((f) => f.key === "permit") : undefined;
    moved = file ? ["permit"] : [];
    const record = {
      ownerId: person._id, name: values.name!, cuisine: values.cuisine!, address: values.address!,
      openingHours: values.openingHours!, phone: person.phone, status: "approved" as const,
      ...(values.permitExpiresOn && seen("permit") ? { permit: { kind: "business_permit" as const, expiresOn: values.permitExpiresOn } } : {}), ...(file ? { permitFileId: file.fileId } : {}),
    };
    const free = await listingToClaim(ctx, tenantId, "restaurant", record.name);
    if (free) await ctx.db.patch("restaurants", free as Id<"restaurants">, { ...record, ...(values.description ? { description: values.description } : {}) });
    else await ctx.db.insert("restaurants", { tenantId, description: values.description ?? "", acceptsPreorders: false, ...record });
  }
  if (!person.roles.includes(kind)) await ctx.db.patch("profiles", person._id, { roles: [...person.roles, kind] });
  return papers.filter((f) => !moved.includes(f.key));
}

const NEXT: Record<PartnerKind, string> = {
  driver: "In Account, switch to Driver, then go online to get rides.",
  guide: "In Account, switch to Guide, then open the days you can guide.",
  resort: "On kadao.app, switch to your resort dashboard to add rooms, rates and photos.",
  restaurant: "On kadao.app, switch to your restaurant dashboard to add your menu and start taking orders.",
};

export const decide = mutation({
  args: { applicationId: v.id("partnerApplications"), approve: v.boolean(), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const a = await ctx.db.get("partnerApplications", args.applicationId);
    requireInTown(a, me, "application_not_found");
    if (a.status !== "submitted") throw new ConvexError({ code: "application_closed" });
    if (a.profileId === me._id) throw new ConvexError({ code: "own_application" });
    const person = await ctx.db.get("profiles", a.profileId);
    const title = PARTNER_FORMS[a.kind].title;
    const note = args.note?.trim() ?? "";
    if (!args.approve) {
      if (note.length < 3 || note.length > 500) throw new ConvexError({ code: "invalid_reason" });
      await ctx.db.patch("partnerApplications", a._id, { status: "rejected", note, decidedBy: me._id, decidedAt: Date.now() });
    } else {
      if (!person || person.suspended || person.deletedAt !== undefined) throw new ConvexError({ code: "owner_account_not_found" });
      if (await isPartner(ctx, person, a.kind)) throw new ConvexError({ code: "already_partner" });
      // Papers may have expired while the application waited.
      const left = await makePartner(ctx, me, person, a.kind, cleanValues(a.kind, a.values), a.files);
      await ctx.db.patch("partnerApplications", a._id, { status: "approved", files: left, decidedBy: me._id, decidedAt: Date.now() });
    }
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: args.approve ? "partner.approved" : "partner.declined", entity: "partnerApplications", entityId: a._id, detail: args.approve ? a.kind : `${a.kind}: ${note}` });
    await addNotification(ctx, {
      tenantId: a.tenantId, profileId: a.profileId, ...(args.approve ? { title: `Welcome to Kadao: ${title}`, body: `Your application is approved. ${NEXT[a.kind]}` }
        : { title: `${title} application not approved`, body: `${note} You can correct it and apply again in Account.` }),
    });
    return null;
  },
});

/** For someone who came in person: the account with a starter password, and the role, in one step. The admin saw the papers. */
export const createFor = mutation({
  args: { kind: partnerKind, username: v.string(), password: v.string(), name: v.string(), phone: v.string(), values: v.record(v.string(), v.string()) },
  returns: v.id("profiles"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const values = cleanValues(args.kind, args.values);
    if (!args.phone.trim()) throw new ConvexError({ code: "invalid_details", fields: ["phone"] });
    const { phone } = validatePersonalDetails({ phone: args.phone }, localDate(Date.now()));
    const profileId = await createUsernameAccount(ctx, { tenantId: me.tenantId, username: args.username, password: args.password, name: args.name, phone: phone ?? null, role: args.kind });
    await makePartner(ctx, me, (await ctx.db.get("profiles", profileId))!, args.kind, values, null);
    const id = await ctx.db.insert("partnerApplications", { tenantId: me.tenantId, profileId, kind: args.kind, status: "approved", values, files: [], byStaff: true, decidedBy: me._id, decidedAt: Date.now() });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "partner.created", entity: "partnerApplications", entityId: id, detail: args.kind });
    return profileId;
  },
});

// ───────────────────────── privacy ─────────────────────────

/** The person deletes their account: their applications and papers go too. */
export async function deleteApplicationsOf(ctx: MutationCtx, profileId: Id<"profiles">) {
  for (const a of await applicationsOf(ctx, profileId)) {
    await deleteFiles(ctx, a);
    await ctx.db.delete("partnerApplications", a._id);
  }
}

/** Daily: applications that were declined or withdrawn are deleted with their papers after 30 days. */
export const purgeClosed = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const before = Date.now() - KEEP_CLOSED_DAYS * DAY_MS;
    let full = false;
    for (const status of ["rejected", "withdrawn"] as const) {
      const rows = await ctx.db.query("partnerApplications").withIndex("by_status_and_decidedAt", (q) => q.eq("status", status).lt("decidedAt", before)).take(50);
      full ||= rows.length === 50;
      for (const a of rows) {
        await deleteFiles(ctx, a);
        await ctx.db.delete("partnerApplications", a._id);
      }
    }
    if (full) await ctx.scheduler.runAfter(0, internal.partners.purgeClosed, {});
    return null;
  },
});
