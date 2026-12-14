import { isTrusted, restaurantPaperValid, trustedUntil, verificationTier, type TrustedKind } from "@kadao/core";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { localDate } from "./time";

/** Kadao Trusted (G-08): which partner a paper belongs to, whether it is Verified, and its Trusted end date. */

export type PartnerDoc = Doc<"resorts"> | Doc<"restaurants"> | Doc<"guides"> | Doc<"drivers">;

export async function partnerDoc(ctx: QueryCtx, kind: TrustedKind, listingId: string): Promise<PartnerDoc | null> {
  if (kind === "resort") { const id = ctx.db.normalizeId("resorts", listingId); return id ? await ctx.db.get("resorts", id) : null; }
  if (kind === "restaurant") { const id = ctx.db.normalizeId("restaurants", listingId); return id ? await ctx.db.get("restaurants", id) : null; }
  if (kind === "guide") { const id = ctx.db.normalizeId("guides", listingId); return id ? await ctx.db.get("guides", id) : null; }
  const id = ctx.db.normalizeId("drivers", listingId);
  return id ? await ctx.db.get("drivers", id) : null;
}

/** The account that runs the listing (gets the reminders). */
export function partnerOwner(kind: TrustedKind, doc: PartnerDoc): Id<"profiles"> | null {
  if (kind === "resort" || kind === "restaurant") return (doc as Doc<"resorts"> | Doc<"restaurants">).ownerId;
  return (doc as Doc<"guides"> | Doc<"drivers">).profileId;
}

export async function partnerName(ctx: QueryCtx, kind: TrustedKind, doc: PartnerDoc) {
  if (kind === "resort" || kind === "restaurant") return (doc as Doc<"resorts"> | Doc<"restaurants">).name;
  return (await ctx.db.get("profiles", (doc as Doc<"guides"> | Doc<"drivers">).profileId))?.name ?? (kind === "guide" ? "Guide" : "Driver");
}

/** Verified (G-06) for each kind: the papers Kadao needs before online bookings or jobs. */
export function partnerVerified(kind: TrustedKind, doc: PartnerDoc, today: string) {
  if (kind === "resort") return verificationTier((doc as Doc<"resorts">).permit, today) === "verified";
  if (kind === "restaurant") return restaurantPaperValid((doc as Doc<"restaurants">).permit, today);
  if (kind === "guide") { const g = doc as Doc<"guides">; return g.status === "approved" && !!g.certificate && g.certificate.expiresOn >= today; }
  const d = doc as Doc<"drivers">;
  return d.status === "approved" && !!d.papers && d.papers.licenseExpiresOn >= today && d.papers.registrationExpiresOn >= today;
}

export const trustedNow = (kind: TrustedKind, doc: PartnerDoc, today: string) => isTrusted(partnerVerified(kind, doc, today), doc.trustedUntil, today);

/** The partner signed in with its active role: a resort or restaurant owner, a guide or a driver. */
export async function myPartner(ctx: QueryCtx, me: Doc<"profiles">): Promise<{ kind: TrustedKind; doc: PartnerDoc } | null> {
  if (me.activeRole === "resort") {
    const doc = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
    return doc ? { kind: "resort", doc } : null;
  }
  if (me.activeRole === "restaurant") {
    const doc = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    return doc && doc.tenantId === me.tenantId ? { kind: "restaurant", doc } : null;
  }
  if (me.activeRole === "guide") {
    const doc = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    return doc ? { kind: "guide", doc } : null;
  }
  if (me.activeRole === "driver") {
    const doc = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    return doc ? { kind: "driver", doc } : null;
  }
  return null;
}

/** Recompute the listing's Trusted end date from its approved papers. No active owner (none, suspended, deleted): not Trusted. */
export async function refreshTrusted(ctx: MutationCtx, kind: TrustedKind, listingId: string) {
  const doc = await partnerDoc(ctx, kind, listingId);
  if (!doc) return;
  const ownerId = partnerOwner(kind, doc);
  const owner = ownerId ? await ctx.db.get("profiles", ownerId) : null;
  const active = owner !== null && owner.tenantId === doc.tenantId && !owner.suspended && !owner.deletedAt;
  const papers = active ? await ctx.db.query("partnerPapers").withIndex("by_listingId_and_status", (q) => q.eq("listingId", listingId).eq("status", "approved")).take(50) : [];
  const until = (active ? trustedUntil(kind, papers, localDate(Date.now())) : null) ?? undefined;
  if (doc.trustedUntil === until) return;
  if (kind === "resort") await ctx.db.patch("resorts", doc._id as Id<"resorts">, { trustedUntil: until });
  else if (kind === "restaurant") await ctx.db.patch("restaurants", doc._id as Id<"restaurants">, { trustedUntil: until });
  else if (kind === "guide") await ctx.db.patch("guides", doc._id as Id<"guides">, { trustedUntil: until });
  else await ctx.db.patch("drivers", doc._id as Id<"drivers">, { trustedUntil: until });
}

/** Every listing an account runs, as Trusted sees them. */
export async function partnerListingsOf(ctx: QueryCtx, profile: Doc<"profiles">): Promise<{ kind: TrustedKind; id: string }[]> {
  const out: { kind: TrustedKind; id: string }[] = [];
  for (const r of await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", profile.tenantId).eq("ownerId", profile._id)).take(5)) out.push({ kind: "resort", id: r._id });
  for (const r of await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", profile._id)).take(5)) out.push({ kind: "restaurant", id: r._id });
  const guide = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).unique();
  if (guide) out.push({ kind: "guide", id: guide._id });
  const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).unique();
  if (driver) out.push({ kind: "driver", id: driver._id });
  return out;
}

/** After an account is suspended, reactivated or deleted: its listings gain or lose the gold badge at once. */
export async function refreshTrustedOf(ctx: MutationCtx, profile: Doc<"profiles">) {
  for (const { kind, id } of await partnerListingsOf(ctx, profile)) await refreshTrusted(ctx, kind, id);
}

/** Delete a listing's papers and their files (a new owner, or the account is deleted). */
export async function deletePapersOf(ctx: MutationCtx, listingId: string) {
  for (const status of ["submitted", "approved", "rejected"] as const) {
    for (const row of await ctx.db.query("partnerPapers").withIndex("by_listingId_and_status", (q) => q.eq("listingId", listingId).eq("status", status)).take(100)) {
      if (row.fileId) await ctx.storage.delete(row.fileId);
      await ctx.db.delete("partnerPapers", row._id);
    }
  }
}
