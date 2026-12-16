import { CONTACT_CHANNELS, cleanContact, type ContactChannel } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { canBrowseService } from "./lib/tenant";
import { localDate } from "./lib/time";
import { attachOwnedUpload } from "./media";
import { sameName } from "./listingAdmin";
import { driverShortName } from "./touristDrivers";

/**
 * Free listings for guides and drivers (decided 2026-12-17): the super admin lists a person who has no Kadao account.
 * A guide shows their own contacts and tourists arrange the tour with them; an LGU certificate is optional. A driver's
 * number is never sent to tourists: they ask for a ride through Kadao (listingInquiries, kind "driver") and staff call
 * the driver. Kadao takes no booking, payment or location for either. People agree to be listed before staff add them.
 */

const kind = v.union(v.literal("guide"), v.literal("driver"));
type Kind = "guide" | "driver";
const vehicle = v.union(v.literal("tricycle"), v.literal("boat"), v.literal("car"), v.literal("van"));
/** A town's free guides, or drivers: the public page shows them all. */
const MAX_PER_KIND = 100;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function invalid(field: string, reason: string): never {
  throw new ConvexError({ code: "invalid_value", field, reason });
}

const oneLine = (raw: string, label: string, max: number) => {
  const s = raw.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  if (s.length > max) invalid(label, `at most ${max} characters`);
  return s;
};

const CONTACT_FIELD: Record<ContactChannel, { label: string; like: string }> = {
  phone: { label: "Phone", like: "a Philippine number such as 0917 123 4567" },
  facebook: { label: "Facebook page", like: "a facebook.com or m.me page link" },
  instagram: { label: "Instagram", like: "an instagram.com page link" },
  website: { label: "Website", like: "an https web address" },
};

const rowsOf = (ctx: QueryCtx, tenantId: Id<"tenants">, k: Kind) =>
  ctx.db.query("freePeople").withIndex("by_tenantId_and_kind", (q) => q.eq("tenantId", tenantId).eq("kind", k)).take(MAX_PER_KIND);

/** A free-listed driver tourists can ask for, or null. */
export async function shownDriver(ctx: QueryCtx, tenantId: Id<"tenants">, id: string): Promise<Doc<"freePeople"> | null> {
  const personId = ctx.db.normalizeId("freePeople", id);
  const doc = personId ? await ctx.db.get("freePeople", personId) : null;
  return doc && doc.tenantId === tenantId && doc.kind === "driver" && doc.visible ? doc : null;
}

const photoUrl = async (ctx: QueryCtx, p: Doc<"freePeople">) => p.photoId ? await ctx.storage.getUrl(p.photoId) : null;

/** What tourists see. A driver has a short name and no contacts: the number stays with Kadao's staff. */
export const listed = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", tenantSlug)).unique();
    if (!tenant) return { guides: [], drivers: [] };
    const today = localDate(Date.now());
    const [guides, drivers] = await Promise.all([
      (await canBrowseService(ctx, tenant, "guides")) ? rowsOf(ctx, tenant._id, "guide") : [],
      (await canBrowseService(ctx, tenant, "rides")) ? rowsOf(ctx, tenant._id, "driver") : [],
    ]);
    const common = async (p: Doc<"freePeople">) => ({ id: p._id, description: p.description, photoUrl: await photoUrl(ctx, p) });
    return {
      guides: await Promise.all(guides.filter((p) => p.visible).map(async (p) => ({
        ...await common(p), name: p.name, specialties: p.specialties, contacts: p.contacts,
        certified: p.certificate !== null && p.certificate.expiresOn >= today,
      }))),
      drivers: await Promise.all(drivers.filter((p) => p.visible).map(async (p) => ({
        ...await common(p), name: driverShortName(p.name), vehicle: p.vehicle ?? "tricycle" as const, seats: p.seats ?? null,
      }))),
    };
  },
});

/** Everyone listed of a kind, for staff. */
export const adminList = query({
  args: { kind },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = await rowsOf(ctx, me.tenantId, args.kind);
    return await Promise.all(rows.sort((a, b) => a.name.localeCompare(b.name)).map(async (p) => ({ ...p, photoUrl: await photoUrl(ctx, p) })));
  },
});

/** Add a person (no `id`) or change their listing. `photoId`: a new upload, null to remove it, missing to keep it. Super admin. */
export const save = mutation({
  args: {
    id: v.optional(v.id("freePeople")),
    kind,
    name: v.string(),
    description: v.string(),
    specialties: v.array(v.string()),
    certificate: v.union(v.object({ number: v.string(), expiresOn: v.string() }), v.null()),
    vehicle: v.optional(vehicle),
    seats: v.optional(v.number()),
    contacts: v.object({ phone: v.optional(v.string()), facebook: v.optional(v.string()), instagram: v.optional(v.string()), website: v.optional(v.string()) }),
    visible: v.boolean(),
    agreed: v.boolean(),
    photoId: v.optional(v.union(v.id("_storage"), v.null())),
  },
  returns: v.id("freePeople"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const existing = args.id ? await ctx.db.get("freePeople", args.id) : null;
    if (args.id && (!existing || existing.tenantId !== me.tenantId || existing.kind !== args.kind)) throw new ConvexError({ code: "listing_not_found" });
    // Their name, photo and number are personal data: they must have said yes.
    if (!args.agreed) throw new ConvexError({ code: "listing_agreement_required" });
    const name = oneLine(args.name, "Name", 80);
    if (!name) invalid("Name", "required");
    const description = args.description.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" ? c : " ")).trim();
    if (description.length > 600) invalid("Description", "at most 600 characters");
    const contacts: Partial<Record<ContactChannel, string>> = {};
    for (const channel of CONTACT_CHANNELS) {
      const raw = args.contacts[channel]?.trim();
      if (!raw) continue;
      const clean = cleanContact(channel, raw);
      if (!clean) invalid(CONTACT_FIELD[channel].label, CONTACT_FIELD[channel].like);
      contacts[channel] = clean;
    }
    const guide = args.kind === "guide";
    if (!guide && !contacts.phone) invalid("Phone", "required, so your team can call the driver");
    if (guide && !Object.keys(contacts).length) invalid("Contacts", "at least one, so tourists can reach the guide");
    const specialties = guide ? [...new Set(args.specialties.map((s) => oneLine(s, "Specialties", 40)).filter(Boolean))] : [];
    if (specialties.length > 8) invalid("Specialties", "at most 8");
    let certificate = null;
    if (guide && args.certificate) {
      const number = oneLine(args.certificate.number, "Certificate number", 60);
      const { expiresOn } = args.certificate;
      if (!number) invalid("Certificate number", "required with an expiry date");
      if (!DATE.test(expiresOn) || Number.isNaN(Date.parse(`${expiresOn}T00:00:00Z`))) invalid("Certificate expiry", "a date");
      certificate = { number, expiresOn };
    }
    if (!guide && args.seats !== undefined && (!Number.isInteger(args.seats) || args.seats < 1 || args.seats > 60)) invalid("Passenger seats", "1 to 60");

    const same = await ctx.db.query("freePeople").withIndex("by_tenantId_and_kind", (q) => q.eq("tenantId", me.tenantId).eq("kind", args.kind)).take(MAX_PER_KIND);
    if (same.some((p) => p._id !== existing?._id && sameName(p.name, name))) throw new ConvexError({ code: "listing_name_taken" });
    if (!existing && same.length >= MAX_PER_KIND) throw new ConvexError({ code: "free_people_limit", max: MAX_PER_KIND });

    if (args.photoId) await attachOwnedUpload(ctx, args.photoId, me._id, "listing_photo");
    const fields = {
      name, description, specialties, certificate, contacts, visible: args.visible,
      vehicle: guide ? undefined : args.vehicle ?? "tricycle", seats: guide ? undefined : args.seats,
      ...(args.photoId !== undefined ? { photoId: args.photoId ?? undefined } : {}),
    };
    if (existing) await ctx.db.patch("freePeople", existing._id, fields);
    const id = existing?._id ?? await ctx.db.insert("freePeople", { tenantId: me.tenantId, kind: args.kind, agreedAt: Date.now(), ...fields });
    if (existing?.photoId && args.photoId !== undefined) await ctx.storage.delete(existing.photoId);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: existing ? "listing.update" : "listing.create", entity: "freePeople", entityId: id, detail: `${args.kind}: ${name}` });
    return id;
  },
});

/** Take the person off Kadao for good, with their photo and number. Requests already sent stay in the inquiries. Super admin. */
export const remove = mutation({
  args: { id: v.id("freePeople") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const me = await requirePermission(ctx, "data:edit");
    const person = await ctx.db.get("freePeople", id);
    if (!person) return null;
    if (person.tenantId !== me.tenantId) throw new ConvexError({ code: "listing_not_found" });
    if (person.photoId) await ctx.storage.delete(person.photoId);
    await ctx.db.delete("freePeople", id);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "listing.delete", entity: "freePeople", entityId: id, detail: person.kind });
    return null;
  },
});
