import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

/**
 * Invites tied to a business (G-05, decided 2026-12-14). An admin invites an owner either to claim a free listing
 * (it has no owner yet) or for a business not on Kadao yet (the owner sets up its listing after accepting, hidden
 * until an admin approves it). Guides and drivers get their own profile, so they take neither.
 */

export type ClaimKind = "resort" | "restaurant";
export type Claim = { kind: ClaimKind; id: string; name: string };

/** The free listing an invite may claim, or why not. */
export async function claimableListing(ctx: QueryCtx, tenantId: Id<"tenants">, kind: ClaimKind, id: string) {
  const doc = kind === "resort"
    ? await (async () => { const rid = ctx.db.normalizeId("resorts", id); return rid ? await ctx.db.get("resorts", rid) : null; })()
    : await (async () => { const rid = ctx.db.normalizeId("restaurants", id); return rid ? await ctx.db.get("restaurants", rid) : null; })();
  if (!doc || doc.tenantId !== tenantId) throw new ConvexError({ code: "listing_not_found" });
  if (doc.ownerId !== null) throw new ConvexError({ code: "listing_has_owner" });
  return doc;
}

/** Checks the business part of a new invite and returns what to store on it. */
export async function inviteBusiness(
  ctx: QueryCtx, tenantId: Id<"tenants">, role: Doc<"accountInvites">["role"],
  args: { claim?: { kind: ClaimKind; id: string }; businessName?: string },
  lead: Doc<"partnerLeads"> | null,
): Promise<{ claim?: Claim; businessName?: string }> {
  if (args.claim) {
    if (args.claim.kind !== role) throw new ConvexError({ code: "invite_business_mismatch" });
    const doc = await claimableListing(ctx, tenantId, args.claim.kind, args.claim.id);
    // Another open invite for the same listing would race this one to it.
    for (const status of ["sending", "pending", "delivery_unknown"] as const) {
      const open = await ctx.db.query("accountInvites").withIndex("by_tenantId_and_claimId_and_status", (q) =>
        q.eq("tenantId", tenantId).eq("claim.id", doc._id).eq("status", status)).first();
      if (open && open.expiresAt > Date.now()) throw new ConvexError({ code: "listing_invite_pending" });
    }
    return { claim: { kind: args.claim.kind, id: doc._id, name: doc.name } };
  }
  if (role !== "resort" && role !== "restaurant") return {};
  const name = (args.businessName ?? lead?.businessName ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ").slice(0, 120);
  return name ? { businessName: name } : {};
}

/** On accepting: the claimed listing becomes the new owner's. Throws when someone else took it first. */
export async function attachClaim(ctx: MutationCtx, invite: Doc<"accountInvites">, profileId: Id<"profiles">) {
  if (!invite.claim) return;
  const doc = await claimableListing(ctx, invite.tenantId, invite.claim.kind, invite.claim.id);
  // The dashboards show one resort and one restaurant per owner: a second would be left unmanaged.
  const owned = invite.claim.kind === "resort"
    ? await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", invite.tenantId).eq("ownerId", profileId)).first()
    : await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", profileId)).first();
  if (owned) throw new ConvexError({ code: "already_owns_listing" });
  if (invite.claim.kind === "resort") await ctx.db.patch("resorts", doc._id as Id<"resorts">, { ownerId: profileId });
  else await ctx.db.patch("restaurants", doc._id as Id<"restaurants">, { ownerId: profileId });
}

const ROLE_NAME: Partial<Record<Doc<"accountInvites">["role"], string>> = {
  resort: "resort owner", restaurant: "restaurant owner", guide: "tour guide", driver: "driver", admin: "admin", super_admin: "super admin",
  accountant: "accountant", lgu_viewer: "LGU viewer",
};

/** Kadao's own invite email (Clerk sends none): what the business is and which role, with the link. */
export function inviteEmail(invite: Pick<Doc<"accountInvites">, "role" | "claim" | "businessName">) {
  const business = invite.claim?.name ?? invite.businessName;
  const role = ROLE_NAME[invite.role] ?? invite.role;
  const subject = business ? `${business} is on Kadao. You're invited as its owner.` : `You're invited to Kadao as a ${role}`;
  const paragraphs = [
    business
      ? `Kadao invited you to manage ${business} as its ${role}. Make your account with this email address to take bookings, inquiries and payouts on Kadao.`
      : `Kadao invited you to join as a ${role}. Make your account with this email address to get started.`,
    "The link works for 7 days. If you did not expect this, ignore this email.",
  ];
  return { subject, paragraphs };
}
