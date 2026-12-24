import { attachOwnedUpload } from "./media";
import { clerkIssuer } from "./lib/authEnvironment";
import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";

import { components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { deleteBugReportsOf } from "./lib/bugReports";
import { deleteSpotPhotosOf } from "./lib/spotPhotos";
import { env, internalAction, internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { EMAIL_SIGN_IN_AVAILABLE } from "./auth";
import { deleteApplicationsOf } from "./partners";
import { role, travelInterest, tenantSettings } from "./schema";
import { audit } from "./lib/audit";
import { requireProfile, signedInProfile } from "./lib/auth";
import { birthdayProblem, personalDetailsFields, validatePersonalDetails } from "./lib/personalDetails";
import { availableCredit, creditParts } from "./lib/ledger";
import { localDate } from "./lib/time";
import { activeBookingForDriver, openOfferForDriver, takeDriverOffDuty } from "./lib/dispatch";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { DEFAULT_TENANT } from "@kadao/core";
import { phMobile } from "./lib/dailyCounter";
import { attachClaim } from "./lib/inviteBusiness";
import { leadFollowsInvite } from "./lib/leadInvites";
import { deletePapersOf, partnerListingsOf, refreshTrusted } from "./lib/trust";


/** A display name others may see: trimmed, single-spaced, no control characters, at most 40 characters. */
function displayName(raw: string | undefined): string {
  const clean = (raw ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40).trim();
  return clean.length > 0 ? clean : "Guest";
}

/**
 * Call right after sign-in / sign-up. Returns the caller's profile, creating a tourist profile
 * for a new email account. Seeded profiles (driver01, admin, …) are linked only by `seed:demoAccounts`,
 * never here, so nobody can claim a seeded role by signing up with its username first.
 */
export const ensureProfile = mutation({
  /** `name`: the first name typed at sign-up; used only when the profile is created. */
  args: { name: v.optional(v.string()) },
  handler: async (ctx, args) => {
    // A trusted migration can link a Clerk identity to an existing profile.
    // Never infer a role or account link from an email or username.
    const existing = await signedInProfile(ctx);
    if (existing) return existing._id;
    const identity = await ctx.auth.getUserIdentity();
    if (identity && identity.issuer === clerkIssuer()) {
      if (!identity.email || identity.emailVerified !== true) {
        throw new ConvexError({ code: "verified_email_required" });
      }
      const username = identity.email.trim().toLowerCase();
      const reserved = await ctx.db.query("profiles")
        .withIndex("by_username", (q) => q.eq("username", username)).unique();
      if (reserved) {
        // Decided 2026-12-06: a verified Clerk email links to the tourist's earlier email account. That
        // account's email was verified at sign-up (its username is the email), and whoever holds the
        // inbox could already reset its password. Staff, driver, guide and business accounts, and
        // accounts already linked to another Clerk user, are never linked here: an admin does that.
        const linkable = username.includes("@") && reserved.roles.every((r) => r === "tourist") && !reserved.clerkTokenIdentifier;
        if (!linkable) throw new ConvexError({ code: "profile_reserved" });
        await ctx.db.patch("profiles", reserved._id, { clerkTokenIdentifier: identity.tokenIdentifier });
        await audit(ctx, { tenantId: reserved.tenantId, actorId: reserved._id, action: "account.clerk_linked", entity: "profiles", entityId: reserved._id });
        await addNotification(ctx, {
          tenantId: reserved.tenantId, profileId: reserved._id, title: "New sign-in linked",
          body: "Your new sign-in method is now linked to your Kadao account, with your bookings and credit. If this was not you, contact Kadao now.",
        });
        return reserved._id;
      }
      const tenant = await ctx.db.query("tenants")
        .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_TENANT)).unique();
      if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
      return await ctx.db.insert("profiles", {
        tenantId: tenant._id,
        clerkTokenIdentifier: identity.tokenIdentifier,
        userId: null,
        username,
        name: displayName(identity.givenName ?? identity.name ?? args.name),
        phone: null,
        roles: ["tourist"],
        activeRole: "tourist",
        suspended: false,
      });
    }
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new ConvexError({ code: "not_signed_in" });

    const linked = await ctx.db
      .query("profiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (linked) return linked._id;

    // Username accounts (demo/staff) or email accounts (tourists). An email always contains "@",
    // so it can never collide with a seeded username such as driver01 or admin.
    const username = await ctx.runQuery(components.authUsername.public.getUsername, { userId });
    const email = username === null ? await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId }) : null;
    const handle = username ?? email;
    if (handle === null) throw new ConvexError({ code: "username_missing" });

    const seeded = await ctx.db
      .query("profiles")
      .withIndex("by_username", (q) => q.eq("username", handle))
      .unique();
    if (seeded) throw new ConvexError({ code: "profile_reserved" });
    // Username accounts are only for seeded demo/staff profiles (linked by seed:demoAccounts or an
    // admin). Tourists sign up by email, so a self-made username account never becomes a profile:
    // that would skip the email check.
    if (username !== null) throw new ConvexError({ code: "username_signup_closed" });

    const tenant = await ctx.db
      .query("tenants")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_TENANT))
      .unique();
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    return await ctx.db.insert("profiles", {
      tenantId: tenant._id,
      userId,
      username: handle,
      // Never derive the name from the email: drivers and dispatchers see it.
      name: displayName(args.name),
      onboardingPending: true,
      phone: null,
      roles: ["tourist"],
      activeRole: "tourist",
      suspended: false,
    });
  },
});

export const previewInvite = query({
  args: { inviteId: v.string() },
  handler: async (ctx, { inviteId }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || identity.issuer !== clerkIssuer() || !identity.email || identity.emailVerified !== true) return null;
    const id = ctx.db.normalizeId("accountInvites", inviteId);
    const invite = id ? await ctx.db.get("accountInvites", id) : null;
    if (!invite) return null;
    const me = await signedInProfile(ctx);
    const accepted = invite.status === "accepted" && invite.acceptedBy === me?._id;
    if (!accepted && (invite.status !== "pending" || invite.expiresAt <= Date.now() ||
        invite.email !== identity.email.trim().toLowerCase())) return null;
    if (me && (me.suspended || me.tenantId !== invite.tenantId)) return null;
    const tenant = await ctx.db.get("tenants", invite.tenantId);
    const business = invite.claim ? { name: invite.claim.name, kind: invite.claim.kind, claim: true }
      : invite.businessName ? { name: invite.businessName, kind: invite.role, claim: false } : null;
    return tenant ? { email: identity.email, role: invite.role, tenant: tenant.name, accepted, business, needsPhone: PARTNER_ROLES.has(invite.role) && !me?.phone } : null;
  },
});

/** Roles that work with tourists: Kadao needs a mobile to reach them (G-05). */
const PARTNER_ROLES = new Set<string>(["resort", "restaurant", "guide", "driver"]);

/** G-05: the business name an admin wrote on this account's "new business" invite, to start the listing form with. */
export const invitedBusiness = query({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async (ctx) => {
    const me = await signedInProfile(ctx);
    if (!me || me.suspended) return null;
    const invite = await ctx.db.query("accountInvites").withIndex("by_acceptedBy_and_role_and_status", (q) =>
      q.eq("acceptedBy", me._id).eq("role", me.activeRole).eq("status", "accepted")).order("desc").first();
    return invite && !invite.claim && invite.businessName ? invite.businessName : null;
  },
});

export const acceptInvite = mutation({
  args: { inviteId: v.id("accountInvites"), phone: v.optional(v.string()) },
  returns: v.id("profiles"),
  handler: async (ctx, { inviteId, phone: rawPhone }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || identity.issuer !== clerkIssuer() || !identity.email || identity.emailVerified !== true) {
      throw new ConvexError({ code: "verified_email_required" });
    }
    const invite = await ctx.db.get("accountInvites", inviteId);
    const email = identity.email.trim().toLowerCase();
    if (!invite) throw new ConvexError({ code: "invite_unavailable" });
    const existing = await signedInProfile(ctx);
    if (existing && (existing.suspended || existing.tenantId !== invite.tenantId)) throw new ConvexError({ code: "invite_unavailable" });
    if (existing && invite.status === "accepted" && invite.acceptedBy === existing._id) return existing._id;
    if (invite.email !== email || invite.status !== "pending" || invite.expiresAt <= Date.now()) throw new ConvexError({ code: "invite_unavailable" });
    const sender = await ctx.db.get("profiles", invite.actorId);
    if (!sender || sender.suspended || sender.tenantId !== invite.tenantId || !sender.roles.includes("super_admin")) {
      throw new ConvexError({ code: "invite_unavailable" });
    }
    if (!existing) {
      const reserved = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", email)).unique();
      if (reserved) throw new ConvexError({ code: "profile_reserved" });
    }
    const phone = rawPhone ? phMobile(rawPhone) : null;
    if (phone !== null && !/^09\d{9}$/.test(phone)) throw new ConvexError({ code: "invalid_details", fields: ["phone"] });
    if (PARTNER_ROLES.has(invite.role) && !existing?.phone && !phone) throw new ConvexError({ code: "invalid_details", fields: ["phone"] });
    const roles = [...new Set([...(existing?.roles ?? ["tourist" as const]), invite.role])];
    const profileId = existing?._id ?? await ctx.db.insert("profiles", {
      tenantId: invite.tenantId, clerkTokenIdentifier: identity.tokenIdentifier,
      userId: null, username: email, name: displayName(identity.givenName ?? identity.name),
      phone, roles, activeRole: invite.role, suspended: false,
    });
    if (existing) await ctx.db.patch("profiles", profileId, { roles, ...(phone && !existing.phone ? { phone } : {}) });
    // G-05: the claimed free listing becomes this owner's (refused if someone else took it first).
    await attachClaim(ctx, invite, profileId);
    await ctx.db.patch("accountInvites", inviteId, {
      status: "accepted", acceptedBy: profileId, grantedRole: !existing?.roles.includes(invite.role), email: undefined,
    });
    await leadFollowsInvite(ctx, invite.leadId, "accepted");
    await audit(ctx, { tenantId: invite.tenantId, actorId: profileId, action: "user.invite_accepted", entity: "accountInvites", entityId: inviteId, detail: invite.role });
    return profileId;
  },
});

/** The signed-in user's profile, or null when signed out / not yet linked. */
export const profile = query({
  args: {},
  handler: async (ctx) => {
    const p = await signedInProfile(ctx);
    if (!p) return null;
    const tenant = await ctx.db.get("tenants", p.tenantId);
    return {
      _id: p._id,
      name: p.name,
      username: p.username,
      roles: p.roles,
      activeRole: p.activeRole,
      suspended: p.suspended,
      onboardingPending: p.onboardingPending === true,
      onboardingBirthdaySaved: p.onboardingPending === true && !!p.birthday,
      travelInterests: p.travelInterests ?? null,
      tenantSlug: tenant?.slug ?? DEFAULT_TENANT,
      tenantName: tenant?.name ?? "",
    };
  },
});

export const saveOnboardingBirthday = mutation({
  args: { birthday: v.string() },
  handler: async (ctx, { birthday }) => {
    const profile = await requireProfile(ctx, { allowPendingOnboarding: true });
    if (!profile.onboardingPending) return null;
    const input = birthday.trim();
    const problem = birthdayProblem(input, localDate(Date.now()));
    if (problem) return problem;
    await ctx.db.patch("profiles", profile._id, { birthday: input });
    return null;
  },
});

export const saveTravelInterests = mutation({
  args: { interests: v.array(travelInterest) },
  handler: async (ctx, { interests }) => {
    const profile = await requireProfile(ctx, { allowPendingOnboarding: true });
    if (profile.activeRole !== "tourist" || (profile.onboardingPending && !profile.birthday)) {
      throw new ConvexError({ code: "onboarding_required" });
    }
    await ctx.db.patch("profiles", profile._id, { travelInterests: [...new Set(interests)] });
    return null;
  },
});

export const completeOnboarding = mutation({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx, { allowPendingOnboarding: true });
    if (!profile.onboardingPending) return null;
    if (!profile.birthday) throw new ConvexError({ code: "onboarding_required" });
    await ctx.db.patch("profiles", profile._id, { onboardingPending: undefined });
    return null;
  },
});

/** Switch between roles the user already holds (never grants a new role). */
export const switchRole = mutation({
  args: { role },
  handler: async (ctx, args) => {
    const p = await requireProfile(ctx);
    if (!p.roles.includes(args.role)) throw new ConvexError({ code: "role_not_held", role: args.role });
    if (p.activeRole === args.role) return null;
    if (p.activeRole === "driver") {
      const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).unique();
      if (driver?.tenantId === p.tenantId) {
        const trip = await activeBookingForDriver(ctx, driver._id);
        const offer = await openOfferForDriver(ctx, driver._id);
        if (trip || offer) throw new ConvexError({ code: "driver_role_busy" });
        await takeDriverOffDuty(ctx, driver, { keepBooked: true });
      }
    }
    await ctx.db.patch("profiles", p._id, { activeRole: args.role });
    return null;
  },
});

/** Public: which sign-in methods this deployment offers (a hosted demo may run without email). */
export const signInOptions = query({
  args: {},
  returns: v.object({ email: v.boolean() }),
  handler: async () => ({ email: EMAIL_SIGN_IN_AVAILABLE }),
});

// ───────────────────────── personal details ─────────────────────────

/** The signed-in person's own details for the account page. Nobody else reads them here. */
export const details = query({
  args: {},
  handler: async (ctx) => {
    const p = await signedInProfile(ctx);
    if (!p) return null;
    return {
      name: p.name, username: p.username, phone: p.phone, birthday: p.birthday ?? null, address: p.address ?? null,
      emergencyContact: p.emergencyContact ?? null, photoUrl: p.photoId ? await ctx.storage.getUrl(p.photoId) : null,
    };
  },
});

/**
 * Save personal details. Name and mobile are needed for bookings; birthday, address and an
 * emergency contact are optional (the emergency contact is who Kadao calls after an SOS).
 */
export const updateDetails = mutation({
  args: personalDetailsFields,
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    await ctx.db.patch("profiles", me._id, validatePersonalDetails(args, localDate(Date.now())));
    return null;
  },
});

/** Save just the mobile number (asked for when booking a ride: the driver calls or texts it). */
export const setPhone = mutation({
  args: { phone: v.string() },
  returns: v.null(),
  handler: async (ctx, { phone }) => {
    const me = await requireProfile(ctx);
    if (!phone.trim()) throw new ConvexError({ code: "invalid_details", fields: ["phone"] });
    await ctx.db.patch("profiles", me._id, validatePersonalDetails({ phone }, localDate(Date.now())));
    return null;
  },
});

/** Set or remove the account photo (JPG/PNG/WebP under 5 MB). The old photo is deleted. */
export const setPhoto = mutation({
  args: { photoId: v.union(v.id("_storage"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { photoId }) => {
    const me = await requireProfile(ctx);
    if (photoId && photoId !== me.photoId) {
      await attachOwnedUpload(ctx, photoId, me._id, "profile_photo");
      const meta = await ctx.db.system.get("_storage", photoId);
      if (!meta || !/^image\/(jpeg|png|webp)$/.test(meta.contentType ?? "") || meta.size > 5 * 1024 * 1024) throw new ConvexError({ code: "invalid_photo" });
    }
    if (me.photoId && me.photoId !== photoId) await ctx.storage.delete(me.photoId);
    await ctx.db.patch("profiles", me._id, { photoId: photoId ?? undefined });
    // Passengers recognise their driver by it: an admin looks at each change.
    if (me.roles.includes("driver") && photoId !== (me.photoId ?? null)) {
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "driver.photo_changed", entity: "profiles", entityId: me._id });
      await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "Driver changed their photo", `${me.name} (${me.username}) ${photoId ? "has a new photo" : "removed their photo"}. Check in Users that it is really them.`);
    }
    return null;
  },
});

/** Run from the Convex dashboard or CLI after verifying the subject in the configured Clerk instance. */
export const linkClerkAccount = internalMutation({
  args: { profileId: v.id("profiles"), subject: v.string() },
  returns: v.null(),
  handler: async (ctx, { profileId, subject }) => {
    const tokenIdentifier = clerkTokenIdentifier(subject);
    const profile = await ctx.db.get("profiles", profileId);
    if (!profile) throw new ConvexError({ code: "profile_missing" });
    const linked = await ctx.db.query("profiles")
      .withIndex("by_clerkTokenIdentifier", (q) => q.eq("clerkTokenIdentifier", tokenIdentifier)).unique();
    if ((linked && linked._id !== profileId) ||
        (profile.clerkTokenIdentifier && profile.clerkTokenIdentifier !== tokenIdentifier)) {
      throw new ConvexError({ code: "identity_already_linked" });
    }
    await ctx.db.patch("profiles", profileId, { clerkTokenIdentifier: tokenIdentifier });
    return null;
  },
});

/** Provision public catalog identity without sample accounts, prices or contacts. */
export const initializeBolinaoCatalog = internalMutation({
  args: {},
  returns: v.id("tenants"),
  handler: async (ctx) => {
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", DEFAULT_TENANT)).unique();
    return tenant?._id ?? await ctx.db.insert("tenants", {
      slug: DEFAULT_TENANT,
      name: "Bolinao",
      timezone: "Asia/Manila",
      emergencyNumbers: [],
    });
  },
});

/** Initialize a clean deployment without sample accounts, prices or emergency numbers. */
export const bootstrapBolinao = internalMutation({
  args: { adminSubject: v.string(), adminName: v.string(), approvalRef: v.string(), settings: tenantSettings },
  returns: v.id("profiles"),
  handler: async (ctx, { adminSubject, adminName, approvalRef, settings }) => {
    const tokenIdentifier = clerkTokenIdentifier(adminSubject);
    const owner = await ctx.db.query("profiles")
      .withIndex("by_clerkTokenIdentifier", (q) => q.eq("clerkTokenIdentifier", tokenIdentifier)).unique();
    const tenant = await ctx.db.query("tenants")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_TENANT)).unique();
    if (tenant && owner?.tenantId === tenant._id && owner.roles.includes("super_admin") && !owner.suspended) return owner._id;
    if (tenant && await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).first()) {
      throw new ConvexError({ code: "tenant_already_initialized" });
    }
    if (owner || await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "kadao_owner")).first()) {
      throw new ConvexError({ code: "profile_reserved" });
    }
    const tenantId = tenant?._id ?? await ctx.db.insert("tenants", {
      slug: DEFAULT_TENANT,
      name: "Bolinao",
      timezone: "Asia/Manila",
      emergencyNumbers: [],
    });
    const reference = approvalRef.trim();
    if (reference.length < 3 || reference.length > 200) throw new ConvexError({ code: "invalid_approval_ref" });
    await ctx.db.insert("settingsVersions", {
      tenantId, version: 1, effectiveFrom: localDate(Date.now()), approvalRef: reference, settings,
    });
    return await ctx.db.insert("profiles", {
      tenantId,
      clerkTokenIdentifier: tokenIdentifier,
      userId: null,
      username: "kadao_owner",
      name: displayName(adminName),
      phone: null,
      roles: ["super_admin"],
      activeRole: "super_admin",
      suspended: false,
    });
  },
});

function clerkTokenIdentifier(subject: string) {
  const issuer = clerkIssuer();
  if (!issuer || !/^user_[A-Za-z0-9]+$/.test(subject)) throw new ConvexError({ code: "invalid_clerk_identity" });
  return `${issuer}|${subject}`;
}

// ───────────────────────── account deletion ─────────────────────────

const ACTIVE_RIDE = new Set(["offering", "accepted", "in_progress"]);
const ACTIVE_ORDER = new Set(["requested", "confirmed", "preparing", "cooking", "ready", "out_for_delivery"]);
const OPEN_CLAIM = new Set(["open", "in_person", "escalated"]);
const RECENT = 200;

/** Why the account cannot be deleted yet (the first reason found), or null. */
async function deletionBlocker(ctx: QueryCtx, me: Doc<"profiles">, today: string): Promise<string | null> {
  if (me.roles.some((r) => r !== "tourist")) return "account_needs_staff";
  const rides = await ctx.db.query("bookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(RECENT);
  if (rides.some((b) => ACTIVE_RIDE.has(b.status))) return "account_has_active_bookings";
  const orders = await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(RECENT);
  if (orders.some((o) => ACTIVE_ORDER.has(o.status))) return "account_has_active_bookings";
  const stays = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(RECENT);
  if (stays.some((b) => b.status === "requested" || (b.status === "confirmed" && b.checkOut >= today && b.completedAt === undefined))) return "account_has_active_bookings";
  const guides = await ctx.db.query("guideBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(RECENT);
  if (guides.some((b) => b.status === "requested" || (b.status === "accepted" && b.date >= today))) return "account_has_active_bookings";
  const events = await ctx.db.query("restaurantEvents").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(RECENT);
  if (events.some((e) => e.status === "requested" || (e.status === "accepted" && e.date >= today))) return "account_has_active_bookings";
  const claims = await ctx.db.query("restaurantClaims").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(RECENT);
  if (claims.some((c) => OPEN_CLAIM.has(c.status))) return "account_has_open_claims";
  const cashOut = await ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).filter((q) => q.eq(q.field("status"), "requested")).first();
  if (cashOut) return "account_has_open_claims";
  // QR money still being checked, or to be sent back: staff need to reach the person.
  const payments = await ctx.db.query("manualPayments").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).filter((q) => q.eq(q.field("status"), "submitted")).first();
  const refund = await ctx.db.query("refundTransfers").withIndex("by_profileId_and_status", (q) => q.eq("profileId", me._id).eq("status", "waiting")).first();
  if (payments || refund) return "account_has_payment";
  // Promo credit cannot be cashed out, so it does not keep the account: it is lost with it.
  if ((await creditParts(ctx, me._id)).cashable > 0) return "account_has_credit";
  return null;
}

/** Whether the signed-in person can delete their account now, and if not, why. */
export const deletionCheck = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx, { allowPendingOnboarding: true });
    return { blocker: await deletionBlocker(ctx, me, localDate(Date.now())), credit: await availableCredit(ctx, me._id) };
  },
});

/**
 * Delete the signed-in tourist's account (Data Privacy Act; app store rules). Personal details,
 * photo, favourites and notifications are erased and the sign-in is unlinked, so signing in again
 * starts a new, empty account. Paid bookings and payments stay, anonymised, for the tax and audit
 * records the law requires. Refused while something is still under way or credit is left to cash out.
 */
export const deleteAccount = mutation({
  args: { confirm: v.literal("DELETE") },
  returns: v.null(),
  handler: async (ctx) => {
    const me = await requireProfile(ctx, { allowPendingOnboarding: true });
    const today = localDate(Date.now());
    const blocker = await deletionBlocker(ctx, me, today);
    if (blocker) throw new ConvexError({ code: blocker });
    // Unpaid bookings and orders never reached anyone: close them.
    for (const b of await ctx.db.query("bookings").withIndex("by_touristId_and_status", (q) => q.eq("touristId", me._id).eq("status", "pending_payment")).take(RECENT)) {
      await ctx.db.patch("bookings", b._id, { status: "cancelled" });
    }
    for (const o of await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(RECENT)) {
      if (o.status === "pending_payment") await ctx.db.patch("restaurantOrders", o._id, { status: "cancelled" });
    }
    for (const kind of ["stay", "restaurant", "dish", "tour", "guide"] as const) {
      for (const f of await ctx.db.query("favorites").withIndex("by_profileId_and_kind", (q) => q.eq("profileId", me._id).eq("kind", kind)).take(500)) {
        await ctx.db.delete("favorites", f._id);
      }
    }
    for (const n of await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(1000)) {
      await ctx.db.delete("notifications", n._id);
    }
    for (const r of await ctx.db.query("rideRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(500)) await ctx.db.delete("rideRequests", r._id);
    // Inquiries they sent stay with the place (admins answer them), but no longer point at the account (G-10).
    for (const i of await ctx.db.query("listingInquiries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(500)) {
      await ctx.db.patch("listingInquiries", i._id, { profileId: undefined, followUpOn: undefined });
    }
    // Their share code stops working (links they shared still open, credited to no one).
    for (const c of await ctx.db.query("shareCodes").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(5)) await ctx.db.delete("shareCodes", c._id);
    // This phone gets no more alerts, and contact details copied onto bookings go too.
    for (const token of await ctx.db.query("pushTokens").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(100)) await ctx.db.delete("pushTokens", token._id);
    for (const s of await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).take(1000)) {
      if (s.contact) await ctx.db.patch("resortBookings", s._id, { contact: undefined });
    }
    for (const o of await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).take(1000)) {
      if (o.deliveryAddress || o.deliveryPin) await ctx.db.patch("restaurantOrders", o._id, { deliveryAddress: undefined, deliveryPin: undefined });
    }
    for (const b of await ctx.db.query("chatBlocks").withIndex("by_blockerId_and_blockedId", (q) => q.eq("blockerId", me._id)).take(500)) await ctx.db.delete("chatBlocks", b._id);
    for (const b of await ctx.db.query("chatBlocks").withIndex("by_blockedId", (q) => q.eq("blockedId", me._id)).take(500)) await ctx.db.delete("chatBlocks", b._id);
    await deleteApplicationsOf(ctx, me._id);
    await deleteSpotPhotosOf(ctx, me._id);
    await deleteBugReportsOf(ctx, me._id);
    // Kadao Trusted papers (DTI, BIR, NBI clearance…) and their files go with the account.
    const listings = await partnerListingsOf(ctx, me);
    for (const request of await ctx.db.query("accountRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(100)) {
      await ctx.db.delete("accountRequests", request._id);
    }
    if (me.photoId) await ctx.storage.delete(me.photoId);
    // A Clerk sign-in is deleted at Clerk too (when the deployment has its Backend API key).
    const clerkSubject = me.clerkTokenIdentifier?.split("|").at(-1);
    if (clerkSubject && /^user_[A-Za-z0-9]+$/.test(clerkSubject)) await ctx.scheduler.runAfter(0, internal.me.deleteClerkUser, { subject: clerkSubject });
    await ctx.db.replace("profiles", me._id, {
      tenantId: me.tenantId,
      userId: null,
      username: `deleted:${me._id}`,
      name: "Deleted account",
      phone: null,
      roles: ["tourist"],
      activeRole: "tourist",
      suspended: true,
      deletedAt: Date.now(),
    });
    for (const { kind, id } of listings) {
      await deletePapersOf(ctx, id);
      await refreshTrusted(ctx, kind, id);
    }
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "account.deleted", entity: "profiles", entityId: me._id });
    return null;
  },
});

// ───────────────────────── data export ─────────────────────────

export const purgeDeletedAccountSpotPhotos = internalMutation({
  args: { authorId: v.id("profiles") },
  returns: v.null(),
  handler: async (ctx, { authorId }) => {
    const author = await ctx.db.get("profiles", authorId);
    if (author?.deletedAt !== undefined) await deleteSpotPhotosOf(ctx, authorId);
    return null;
  },
});

const EXPORT_ROWS = 500;
/** Internal or other people's fields left out of a person's own export. */
const NOT_EXPORTED = new Set(["tenantId", "touristId", "profileId", "userId", "clerkTokenIdentifier", "uploadBudget", "riderToken", "tripCodeFailures", "tripCodeLockedUntil", "photoId", "photoIds", "photos", "authorId", "reporterId", "requestHash", "proofId", "reviewedBy", "sentBy"]);

function exported<T extends { _id: string; _creationTime: number }>(doc: T) {
  const out: Record<string, unknown> = { id: doc._id, createdAt: new Date(doc._creationTime).toISOString() };
  for (const [key, value] of Object.entries(doc)) {
    if (key !== "_id" && key !== "_creationTime" && !NOT_EXPORTED.has(key)) out[key] = value;
  }
  return out;
}

/**
 * "Download my data" (Data Privacy Act right of access): the signed-in person's own details and
 * records as JSON — bookings, orders, stays, tours, events, claims, credit, cash-outs, favourites,
 * SOS alerts and notifications. Up to 500 of each, newest first.
 */
export const exportData = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx, { allowPendingOnboarding: true });
    const mine = <T extends { _id: string; _creationTime: number }>(rows: T[]) => rows.map(exported);
    const [rides, orders, stays, guideBookings, events, claims, ledger, cashOuts, notifications, sos] = await Promise.all([
      ctx.db.query("bookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("guideBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("restaurantEvents").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("restaurantClaims").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(EXPORT_ROWS),
      ctx.db.query("sosEvents").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(EXPORT_ROWS),
    ]);
    const favorites = [];
    for (const kind of ["stay", "restaurant", "dish", "tour", "guide"] as const) {
      favorites.push(...await ctx.db.query("favorites").withIndex("by_profileId_and_kind", (q) => q.eq("profileId", me._id).eq("kind", kind)).take(EXPORT_ROWS));
    }
    return {
      exportedAt: new Date().toISOString(),
      account: {
        username: me.username, name: me.name, phone: me.phone, roles: me.roles, birthday: me.birthday ?? null,
        travelInterests: me.travelInterests ?? [],
        address: me.address ?? null, emergencyContact: me.emergencyContact ?? null, alertEmail: me.alertEmail ?? null, hasPhoto: me.photoId !== undefined,
        createdAt: new Date(me._creationTime).toISOString(),
      },
      credit: { balance: await availableCredit(ctx, me._id), entries: mine(ledger) },
      rides: mine(rides),
      savedRides: mine(await ctx.db.query("rideRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(EXPORT_ROWS)),
      restaurantOrders: mine(orders),
      stays: mine(stays),
      guideBookings: mine(guideBookings),
      restaurantEvents: mine(events),
      refundClaims: mine(claims),
      visitorPhotos: mine(await ctx.db.query("spotPhotos").withIndex("by_authorId", (q) => q.eq("authorId", me._id)).order("desc").take(EXPORT_ROWS)),
      // Payout details are the person's own; only the last digits are kept in the file.
      cashOuts: cashOuts.map((r) => ({ ...exported(r), payout: { method: r.payout.method, accountName: r.payout.accountName, accountNumber: `••••${r.payout.accountNumber.slice(-4)}` } })),
      qrPayments: mine(await ctx.db.query("manualPayments").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(EXPORT_ROWS)),
      refundsToWallet: mine(await ctx.db.query("refundTransfers").withIndex("by_profileId_and_status", (q) => q.eq("profileId", me._id)).take(EXPORT_ROWS)),
      problemReports: mine(await ctx.db.query("bugReports").withIndex("by_reporterId", (q) => q.eq("reporterId", me._id)).order("desc").take(EXPORT_ROWS)),
      favorites: mine(favorites),
      sosAlerts: mine(sos),
      notifications: mine(notifications),
    };
  },
});

/** Delete the person's Clerk user after they deleted their Kadao account. Without a key it only logs. */
export const deleteClerkUser = internalAction({
  args: { subject: v.string() },
  returns: v.null(),
  handler: async (_ctx, { subject }) => {
    const key = env.CLERK_SECRET_KEY;
    if (!key) {
      console.warn("CLERK_SECRET_KEY is not set: the Clerk user of a deleted account was not deleted.");
      return null;
    }
    const response = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(subject)}`, { method: "DELETE", headers: { Authorization: `Bearer ${key}` } });
    // 404: already gone. Anything else is retried by hand from the logs.
    if (!response.ok && response.status !== 404) throw new Error(`Clerk user deletion failed with HTTP ${response.status}`);
    return null;
  },
});
