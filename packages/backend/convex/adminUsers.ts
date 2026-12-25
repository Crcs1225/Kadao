import { ROLES, verificationTier, type Role } from "@kadao/core";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { compareValues, ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, env, internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { adminListPage, matches } from "./lib/adminPages";
import { requirePermission } from "./lib/auth";
import { activeBookingForDriver, takeDriverOffDuty } from "./lib/dispatch";
import { addNotification } from "./lib/notifications";
import { localDate } from "./lib/time";
import { hasUsernameSignIn, resetUsernamePassword } from "./lib/usernameAccount";
import { personalDetailsFields, validatePersonalDetails } from "./lib/personalDetails";
import { role } from "./schema";
import { requireInTown } from "./lib/town";
import { emailBody, emailEnabled, sendCountedEmail } from "./lib/emailBudget";
import { inviteBusiness, inviteEmail } from "./lib/inviteBusiness";
import { leadFollowsInvite } from "./lib/leadInvites";
import { refreshTrustedOf } from "./lib/trust";
import { restaurantOf } from "./lib/ownRestaurant";

const access = v.union(v.literal("active"), v.literal("suspended"), v.literal("unlinked"));
const account = v.object({
  id: v.id("profiles"), name: v.string(), username: v.string(), roles: v.array(role),
  activeRole: role, suspended: v.boolean(), linked: v.boolean(),
});
const detailsPatch = v.object(personalDetailsFields).partial();
const revealedDetails = v.object({ ...personalDetailsFields, phone: v.union(v.string(), v.null()) });

function accountRow(profile: Doc<"profiles">) {
  return {
    id: profile._id, name: profile.name, username: profile.username, roles: profile.roles,
    activeRole: profile.activeRole, suspended: profile.suspended, linked: profile.userId !== null || Boolean(profile.clerkTokenIdentifier),
  };
}

/**
 * Admins manage everyone but staff admins; the super admin also manages admins (for example to suspend a
 * misbehaving one). Nobody manages a super admin or themselves here.
 */
function canManage(actor: Doc<"profiles">, target: Doc<"profiles">) {
  if (actor._id === target._id || target.roles.includes("super_admin")) return false;
  return actor.activeRole === "super_admin" || !target.roles.includes("admin");
}

function canManageDetails(actor: Doc<"profiles">, target: Doc<"profiles">) {
  return actor._id === target._id || actor.activeRole === "super_admin" || canManage(actor, target);
}

export const list = query({
  args: { paginationOpts: paginationOptsValidator, activeRole: v.optional(role), access: v.optional(access), search: v.optional(v.string()) },
  returns: paginationResultValidator(account),
  handler: async (ctx, { paginationOpts, activeRole, access, search }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const profiles = ctx.db.query("profiles");
    const scoped = activeRole
      ? profiles.withIndex("by_tenantId_and_activeRole", (q) => q.eq("tenantId", actor.tenantId).eq("activeRole", activeRole))
      : profiles.withIndex("by_tenantId", (q) => q.eq("tenantId", actor.tenantId));
    return await adminListPage<"profiles", ReturnType<typeof accountRow>>(scoped.order("desc"), paginationOpts, {
      narrowed: Boolean(search?.trim() || access),
      rows: async (docs) => docs.map(accountRow),
      keep: (row) => (!access || access === (row.suspended ? "suspended" : row.linked ? "active" : "unlinked")) && matches(search, row.name, row.username),
    });
  },
});

export const detail = query({
  args: { profileId: v.string() },
  handler: async (ctx, { profileId }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const id = ctx.db.normalizeId("profiles", profileId);
    const target = id ? await ctx.db.get("profiles", id) : null;
    if (!target || target.tenantId !== actor.tenantId) return null;
    const [driver, guide, resorts] = await Promise.all([
      target.roles.includes("driver") ? ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique() : null,
      target.roles.includes("guide") ? ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique() : null,
      target.roles.includes("resort") ? ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) =>
        q.eq("tenantId", actor.tenantId).eq("ownerId", target._id)).take(11) : [],
    ]);
    const today = localDate(Date.now());
    return {
      ...accountRow(target),
      manageable: canManage(actor, target),
      rolesChangeable: actor.activeRole === "super_admin" && canManage(actor, target),
      detailsManageable: canManageDetails(actor, target),
      passwordResettable: canManage(actor, target) && hasUsernameSignIn(target),
      driver: driver?.tenantId === actor.tenantId ? { status: driver.status, plate: driver.plate, licenseNo: driver.licenseNo ?? "" } : null,
      guide: guide?.tenantId === actor.tenantId ? { status: guide.status, certificate: guide.certificate } : null,
      resorts: resorts.slice(0, 10).map((resort) => ({ id: resort._id, name: resort.name, status: verificationTier(resort.permit, today) })),
      moreResorts: resorts.length > 10,
    };
  },
});

export const revealPersonalDetails = mutation({
  args: { profileId: v.id("profiles") },
  returns: revealedDetails,
  handler: async (ctx, { profileId }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const target = await ctx.db.get("profiles", profileId);
    requireInTown(target, actor, "profile_missing");
    if (!canManageDetails(actor, target)) throw new ConvexError({ code: "forbidden" });
    await audit(ctx, {
      tenantId: actor.tenantId, actorId: actor._id, action: "user.reveal_details",
      entity: "profiles", entityId: target._id,
    });
    return {
      name: target.name, phone: target.phone, birthday: target.birthday ?? null,
      address: target.address ?? null, emergencyContact: target.emergencyContact ?? null,
    };
  },
});

export const updatePersonalDetails = mutation({
  args: { profileId: v.id("profiles"), expected: v.optional(revealedDetails), ...detailsPatch.fields },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const target = await ctx.db.get("profiles", args.profileId);
    requireInTown(target, actor, "profile_missing");
    if (!canManageDetails(actor, target)) throw new ConvexError({ code: "forbidden" });
    const normalized = validatePersonalDetails(args, localDate(Date.now()));
    const fields = (Object.keys(normalized) as (keyof typeof normalized)[])
      .filter((key) => compareValues(normalized[key], target[key]) !== 0);
    if (!fields.length) return null;
    const expected = args.expected;
    if (expected && fields.some((key) => compareValues(expected[key], target[key] ?? null) !== 0)) {
      throw new ConvexError({ code: "profile_details_changed" });
    }
    await ctx.db.patch("profiles", target._id, Object.fromEntries(fields.map((key) => [key, normalized[key]])));
    await audit(ctx, {
      tenantId: actor.tenantId, actorId: actor._id, action: "user.update_details",
      entity: "profiles", entityId: target._id, detail: fields.join(", "),
    });
    return null;
  },
});

export const update = mutation({
  args: { profileId: v.id("profiles"), name: v.optional(v.string()), suspended: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const target = await ctx.db.get("profiles", args.profileId);
    requireInTown(target, actor, "profile_missing");
    if (!canManage(actor, target)) throw new ConvexError({ code: "forbidden" });

    if (args.name !== undefined) {
      const name = args.name.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
      if (!name || name.length > 80) throw new ConvexError({ code: "invalid_account_name" });
      if (name !== target.name) {
        await ctx.db.patch("profiles", target._id, { name });
        await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "user.rename", entity: "profiles", entityId: target._id });
      }
    }
    if (args.suspended !== undefined && args.suspended !== target.suspended) {
      if (args.suspended && target.roles.includes("driver")) {
        const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique();
        if (driver?.tenantId === actor.tenantId) {
          const trip = await activeBookingForDriver(ctx, driver._id);
          if (trip?.status === "in_progress") throw new ConvexError({ code: "account_driver_on_trip" });
          await takeDriverOffDuty(ctx, driver);
        }
      }
      await ctx.db.patch("profiles", target._id, { suspended: args.suspended });
      await refreshTrustedOf(ctx, { ...target, suspended: args.suspended });
      await audit(ctx, {
        tenantId: actor.tenantId, actorId: actor._id, action: args.suspended ? "user.suspend" : "user.reactivate",
        entity: "profiles", entityId: target._id,
      });
    }
    return null;
  },
});

/** A role is taken away only when nobody is left waiting for its holder. */
async function requireRoleFree(ctx: MutationCtx, target: Doc<"profiles">, removed: Role) {
  if (removed === "driver") {
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique();
    if (driver?.tenantId !== target.tenantId) return;
    if ((await activeBookingForDriver(ctx, driver._id))?.status === "in_progress") throw new ConvexError({ code: "account_driver_on_trip" });
    await takeDriverOffDuty(ctx, driver);
  }
  if (removed === "guide") {
    const guide = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique();
    if (!guide) return;
    for (const status of ["requested", "accepted"] as const) {
      const open = await ctx.db.query("guideBookings").withIndex("by_guideId_and_status_and_date", (q) =>
        q.eq("guideId", guide._id).eq("status", status).gte("date", localDate(Date.now()))).first();
      if (open) throw new ConvexError({ code: "role_has_tours" });
    }
  }
  const listing = removed === "resort"
    ? await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", target.tenantId).eq("ownerId", target._id)).first()
    : removed === "restaurant" ? await restaurantOf(ctx, target._id) : null;
  if (listing) throw new ConvexError({ code: "role_has_listing" });
}

/**
 * The super admin sets which roles an account holds, without an invitation. The account keeps using the role it
 * is in unless that one is taken away. Drivers, guides and owners still send their details to be approved.
 */
export const setRoles = mutation({
  args: { profileId: v.id("profiles"), roles: v.array(role), expected: v.array(role) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "data:browse");
    const target = await ctx.db.get("profiles", args.profileId);
    requireInTown(target, actor, "profile_missing");
    if (target.deletedAt || !canManage(actor, target)) throw new ConvexError({ code: "forbidden" });
    if (compareValues([...args.expected].sort(), [...target.roles].sort()) !== 0) throw new ConvexError({ code: "roles_changed" });
    // Everyone who travels with Kadao keeps their trips: a tourist role is never taken away.
    const roles = ROLES.filter((r) => args.roles.includes(r) || (r === "tourist" && target.roles.includes(r)));
    if (!roles.length) throw new ConvexError({ code: "role_required" });
    const added = roles.filter((r) => !target.roles.includes(r));
    const removed = target.roles.filter((r) => !roles.includes(r));
    if (added.includes("toda_dispatcher")) throw new ConvexError({ code: "role_not_offered" });
    if (!added.length && !removed.length) return null;

    for (const r of removed) {
      await requireRoleFree(ctx, target, r);
      // Its invitation no longer offers "Remove access".
      const invites = await ctx.db.query("accountInvites").withIndex("by_acceptedBy_and_role_and_status", (q) =>
        q.eq("acceptedBy", target._id).eq("role", r).eq("status", "accepted")).take(20);
      for (const invite of invites) await ctx.db.patch("accountInvites", invite._id, { status: "access_removed" });
    }
    // Same record as an accepted invitation: the grant can be undone from Invitations, and this super admin
    // cannot take away roles that others gave (removeInvitedRole).
    if (added.includes("super_admin")) {
      await ctx.db.insert("accountInvites", {
        tenantId: actor.tenantId, actorId: actor._id, role: "super_admin", status: "accepted", expiresAt: Date.now(), grantedRole: true, acceptedBy: target._id,
      });
    }
    const activeRole = roles.includes(target.activeRole) ? target.activeRole : roles.includes("tourist") ? "tourist" : roles[0]!;
    await ctx.db.patch("profiles", target._id, { roles, activeRole });
    await audit(ctx, {
      tenantId: actor.tenantId, actorId: actor._id, action: "user.set_roles", entity: "profiles", entityId: target._id,
      detail: [...added.map((r) => `+${r}`), ...removed.map((r) => `-${r}`)].join(", "),
    });
    let guided = 0;
    for (const r of added) if ((r === "driver" || r === "guide") && await askForPapers(ctx, target, r)) guided++;
    if (!added.length || guided < added.length) {
      await addNotification(ctx, {
        tenantId: target.tenantId, profileId: target._id, title: "Your Kadao access changed",
        body: added.length ? "Kadao gave your account a new role. Switch to it in your account." : "Kadao removed a role from your account. Contact Kadao if this is a mistake.",
      });
    }
    return null;
  },
});

/** The button that opens each role's side of the app (mobile role-options.ts). */
const SWITCH_LABEL = { driver: "Switch to driving", guide: "Switch to guiding" } as const;

/**
 * A new driver or guide cannot work until Kadao checked their form, so their notice says exactly what to do and
 * opens the form. False when Kadao already has their details (the role was given back): nothing to fill in.
 */
async function askForPapers(ctx: MutationCtx, target: Doc<"profiles">, kind: "driver" | "guide") {
  const record = await ctx.db.query(kind === "driver" ? "drivers" : "guides").withIndex("by_profileId", (q) => q.eq("profileId", target._id)).unique();
  if (record && record.status !== "rejected") return false;
  await addNotification(ctx, {
    tenantId: target.tenantId, profileId: target._id, partnerForm: kind,
    title: kind === "driver" ? "Next step: send your driver papers" : "Next step: send your guide papers",
    body: `In the Kadao app, open Profile, tap ${SWITCH_LABEL[kind]}, then Fill in the ${kind} form. Kadao checks it, then you can start.`,
  });
  return true;
}

/** For a driver or staff member who forgot their password: the admin reads the new one to them. Shown once. */
export const resetPassword = mutation({
  args: { profileId: v.id("profiles") },
  returns: v.string(),
  handler: async (ctx, { profileId }) => {
    const actor = await requirePermission(ctx, "user:suspend");
    const target = await ctx.db.get("profiles", profileId);
    requireInTown(target, actor, "profile_missing");
    if (!canManage(actor, target)) throw new ConvexError({ code: "forbidden" });
    const password = await resetUsernamePassword(ctx, target);
    await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "user.reset_password", entity: "profiles", entityId: target._id });
    await addNotification(ctx, {
      tenantId: target.tenantId, profileId: target._id, email: true, title: "Your password was reset",
      body: "Kadao gave you a new starter password. Change it now in your account. If you did not ask for this, write to support@kadao.app.",
    });
    return password;
  },
});

const INVITE_DAYS = 7;
const DAY_MS = 86_400_000;

export const listInvites = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const actor = await requirePermission(ctx, "data:browse");
    const actorGrant = await ctx.db.query("accountInvites").withIndex("by_acceptedBy_and_role_and_status", (q) =>
      q.eq("acceptedBy", actor._id).eq("role", "super_admin").eq("status", "accepted")).first();
    const result = await ctx.db.query("accountInvites").withIndex("by_tenantId", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(50, Math.max(1, Math.floor(paginationOpts.numItems) || 20)), maximumRowsRead: 100, maximumBytesRead: 1024 * 1024 });
    return { ...result, page: await Promise.all(result.page.map(async ({ _id, email, role, status, expiresAt, actorId, acceptedBy, grantedRole, clerkRevocation }) => ({
      _id, email: email ?? null, name: acceptedBy ? (await ctx.db.get("profiles", acceptedBy))?.name ?? null : null,
      role, status, expiresAt, clerkRevocation: clerkRevocation ?? null,
      removable: status === "accepted" && role !== "tourist" && grantedRole === true && acceptedBy !== actor._id && (!actorGrant?.grantedRole || actorId === actor._id),
    }))) };
  },
});

const claimArg = v.optional(v.object({ kind: v.union(v.literal("resort"), v.literal("restaurant")), id: v.string() }));

export const reserveInvite = internalMutation({
  args: { email: v.string(), role, leadId: v.optional(v.id("partnerLeads")), claim: claimArg, businessName: v.optional(v.string()) },
  returns: v.id("accountInvites"),
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "data:browse");
    const email = args.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ConvexError({ code: "invalid_invite_email" });
    const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", email)).unique();
    if (profile && (profile.tenantId !== actor.tenantId || profile.suspended || profile.roles.includes(args.role))) {
      throw new ConvexError({ code: "invite_account_unavailable" });
    }
    if (profile && !profile.clerkTokenIdentifier) throw new ConvexError({ code: "invite_clerk_link_required" });
    const now = Date.now();
    for (const status of ["sending", "pending", "delivery_unknown"] as const) {
      const current = await ctx.db.query("accountInvites").withIndex("by_tenantId_and_email_and_status", (q) =>
        q.eq("tenantId", actor.tenantId).eq("email", email).eq("status", status)).order("desc").first();
      if (current && current.expiresAt > now) throw new ConvexError({ code: "invite_already_pending" });
    }
    const lead = args.leadId ? await ctx.db.get("partnerLeads", args.leadId) : null;
    if (args.leadId && (!lead || lead.tenantId !== actor.tenantId)) throw new ConvexError({ code: "lead_not_found" });
    const business = await inviteBusiness(ctx, actor.tenantId, args.role, args, lead);
    const inviteId = await ctx.db.insert("accountInvites", {
      tenantId: actor.tenantId, actorId: actor._id, email, role: args.role, status: "sending", expiresAt: now + 60_000, ...(lead ? { leadId: lead._id } : {}), ...business,
    });
    await ctx.scheduler.runAt(now + 60_000, internal.adminUsers.redactExpiredInvite, { inviteId });
    return inviteId;
  },
});

export const finishInvite = internalMutation({
  args: { inviteId: v.id("accountInvites"), clerkInvitationId: v.optional(v.string()), uncertain: v.optional(v.boolean()), inviteUrl: v.optional(v.string()) },
  returns: v.boolean(),
  handler: async (ctx, { inviteId, clerkInvitationId, uncertain, inviteUrl }) => {
    const invite = await ctx.db.get("accountInvites", inviteId);
    if (!invite || !["sending", "delivery_unknown"].includes(invite.status) || !invite.email) return false;
    if (!clerkInvitationId && !uncertain) {
      await ctx.db.patch("accountInvites", inviteId, { status: "failed", email: undefined });
      return false;
    }
    const expiresAt = invite._creationTime + INVITE_DAYS * DAY_MS;
    if (expiresAt <= Date.now()) return false;
    await ctx.db.patch("accountInvites", inviteId, { status: uncertain ? "delivery_unknown" : "pending", clerkInvitationId, expiresAt });
    await ctx.scheduler.runAt(expiresAt, internal.adminUsers.redactExpiredInvite, { inviteId });
    if (uncertain) return false;
    // Kadao's own email (G-05): Clerk was asked not to send one. Invites always go, past the email limit too.
    if (inviteUrl) {
      const { subject, paragraphs } = inviteEmail(invite);
      const mail = emailBody(subject, paragraphs, { label: "Accept the invite", url: inviteUrl });
      await sendCountedEmail(ctx, { kind: "invite", to: invite.email, subject, ...mail, inviteId });
    }
    await leadFollowsInvite(ctx, invite.leadId, "sent", inviteId);
    await audit(ctx, { tenantId: invite.tenantId, actorId: invite.actorId, action: "user.invite_sent", entity: "accountInvites", entityId: inviteId, detail: invite.role });
    return true;
  },
});

export const redactExpiredInvite = internalMutation({
  args: { inviteId: v.id("accountInvites") },
  returns: v.null(),
  handler: async (ctx, { inviteId }) => {
    const invite = await ctx.db.get("accountInvites", inviteId);
    if (invite?.email && invite.expiresAt <= Date.now()) {
      if (invite.status === "sending") {
        // An interrupted action might already have sent mail. Preserve the reconciliation key.
        const expiresAt = invite._creationTime + INVITE_DAYS * DAY_MS;
        if (expiresAt > Date.now()) {
          await ctx.db.patch("accountInvites", inviteId, { status: "delivery_unknown", expiresAt });
          await ctx.scheduler.runAt(expiresAt, internal.adminUsers.redactExpiredInvite, { inviteId });
          return null;
        }
      }
      await ctx.db.patch("accountInvites", inviteId, { email: undefined });
      if (invite.status === "pending" || invite.status === "delivery_unknown") await leadFollowsInvite(ctx, invite.leadId, "expired", inviteId);
    }
    return null;
  },
});

export const sendInvite = action({
  args: { email: v.string(), role, leadId: v.optional(v.id("partnerLeads")), claim: claimArg, businessName: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const inviteId: Id<"accountInvites"> = await ctx.runMutation(internal.adminUsers.reserveInvite, args);
    const secret = env.CLERK_SECRET_KEY;
    const origin = env.SITE_URL;
    if (!secret || !origin) {
      await ctx.runMutation(internal.adminUsers.finishInvite, { inviteId });
      throw new ConvexError({ code: "invite_service_unavailable" });
    }
    let clerkInvitationId: string | undefined;
    let uncertain = false;
    const ownEmail = emailEnabled();
    try {
      const redirectUrl = new URL(`/sign-up/clerk/managed?invite=${encodeURIComponent(inviteId)}`, origin);
      if (secret.startsWith("sk_live_") && redirectUrl.protocol !== "https:") throw new Error("Clerk requires a production HTTPS origin");
      uncertain = true;
      const response = await fetch("https://api.clerk.com/v1/invitations", {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          email_address: args.email.trim().toLowerCase(), expires_in_days: INVITE_DAYS,
          ignore_existing: true, public_metadata: { kadaoInviteId: inviteId },
          redirect_url: redirectUrl.href,
          // Kadao sends its own invite email when it can (G-05); otherwise Clerk sends its plain one.
          notify: !ownEmail,
        }),
      });
      if (!response.ok) {
        uncertain = response.status >= 500 || response.status === 408;
        throw new Error("Clerk invitation request failed");
      }
      const invitation: { id?: unknown; url?: unknown } = await response.json();
      if (typeof invitation.id !== "string") throw new Error("Clerk invitation ID missing");
      clerkInvitationId = invitation.id;
      // Clerk's link carries the sign-up ticket; without it the plain sign-up page works with the same email.
      const inviteUrl = ownEmail ? (typeof invitation.url === "string" && invitation.url.startsWith("https://") ? invitation.url : redirectUrl.href) : undefined;
      const sent = await ctx.runMutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId, ...(inviteUrl ? { inviteUrl } : {}) });
      if (!sent) throw new Error("Kadao invitation could not be activated");
      return null;
    } catch {
      await ctx.runMutation(internal.adminUsers.finishInvite, { inviteId, uncertain, clerkInvitationId });
      throw new ConvexError({ code: uncertain ? "invite_delivery_unknown" : "invite_delivery_failed" });
    }
  },
});

export const getUnconfirmedInvite = internalQuery({
  args: { inviteId: v.id("accountInvites") },
  handler: async (ctx, { inviteId }) => {
    const actor = await requirePermission(ctx, "data:browse");
    const invite = await ctx.db.get("accountInvites", inviteId);
    if (!invite || invite.tenantId !== actor.tenantId || !invite.email ||
        invite.status !== "delivery_unknown" || invite.expiresAt <= Date.now()) throw new ConvexError({ code: "invite_unavailable" });
    return { email: invite.email };
  },
});

export const checkInviteDelivery = action({
  args: { inviteId: v.id("accountInvites") },
  returns: v.null(),
  handler: async (ctx, { inviteId }): Promise<null> => {
    const invite: { email: string } = await ctx.runQuery(internal.adminUsers.getUnconfirmedInvite, { inviteId });
    const secret = env.CLERK_SECRET_KEY;
    if (!secret) throw new ConvexError({ code: "invite_service_unavailable" });
    const url = new URL("https://api.clerk.com/v1/invitations");
    url.searchParams.set("query", invite.email);
    url.searchParams.set("limit", "50");
    const response = await fetch(url, { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new ConvexError({ code: "invite_delivery_unknown" });
    const payload: unknown = await response.json();
    const entries = Array.isArray(payload) ? payload
      : payload && typeof payload === "object" && "data" in payload && Array.isArray(payload.data) ? payload.data : [];
    const match = entries.find((item) => typeof item?.email_address === "string" && item.email_address.toLowerCase() === invite.email && item?.public_metadata?.kadaoInviteId === inviteId &&
      (item.status === "pending" || item.status === "accepted") && typeof item.id === "string");
    // Kadao sends the email itself when it can (Clerk was told not to): use the invitation's ticket link.
    const inviteUrl = emailEnabled() ? (typeof match?.url === "string" && match.url.startsWith("https://") ? match.url
      : env.SITE_URL ? new URL(`/sign-up/clerk/managed?invite=${encodeURIComponent(inviteId)}`, env.SITE_URL).href : undefined) : undefined;
    if (!match || !(await ctx.runMutation(internal.adminUsers.finishInvite, { inviteId, clerkInvitationId: match.id, ...(inviteUrl ? { inviteUrl } : {}) }))) {
      throw new ConvexError({ code: "invite_delivery_unknown" });
    }
    return null;
  },
});

export const revokeInvite = mutation({
  args: { inviteId: v.id("accountInvites") },
  returns: v.null(),
  handler: async (ctx, { inviteId }) => {
    const actor = await requirePermission(ctx, "data:browse");
    const invite = await ctx.db.get("accountInvites", inviteId);
    if (!invite || invite.tenantId !== actor.tenantId || !["pending", "delivery_unknown"].includes(invite.status) || invite.expiresAt <= Date.now()) {
      throw new ConvexError({ code: "invite_unavailable" });
    }
    await ctx.db.patch("accountInvites", inviteId, { status: "revoked", email: undefined, clerkRevocation: invite.clerkInvitationId ? "pending" : "failed" });
    if (invite.clerkInvitationId) {
      await ctx.scheduler.runAfter(0, internal.adminUsers.revokeClerkInvitation, { inviteId, clerkInvitationId: invite.clerkInvitationId, attempt: 1 });
    }
    await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "user.invite_revoked", entity: "accountInvites", entityId: inviteId, detail: invite.role });
    return null;
  },
});

export const removeInvitedRole = mutation({
  args: { inviteId: v.id("accountInvites") },
  returns: v.null(),
  handler: async (ctx, { inviteId }) => {
    const actor = await requirePermission(ctx, "data:browse");
    const invite = await ctx.db.get("accountInvites", inviteId);
    if (!invite || invite.tenantId !== actor.tenantId || invite.status !== "accepted" ||
        !invite.grantedRole || !invite.acceptedBy || invite.acceptedBy === actor._id || invite.role === "tourist") {
      throw new ConvexError({ code: "invite_unavailable" });
    }
    const actorGrant = await ctx.db.query("accountInvites").withIndex("by_acceptedBy_and_role_and_status", (q) =>
      q.eq("acceptedBy", actor._id).eq("role", "super_admin").eq("status", "accepted")).first();
    if (actorGrant?.grantedRole && invite.actorId !== actor._id) throw new ConvexError({ code: "forbidden" });
    const target = await ctx.db.get("profiles", invite.acceptedBy);
    requireInTown(target, actor, "invite_unavailable");
    // The same rule as setRoles: nobody is left waiting for a guide, a driver or a place without an owner.
    if (target.roles.includes(invite.role)) await requireRoleFree(ctx, target, invite.role);
    const roles = target.roles.filter((role) => role !== invite.role);
    if (!roles.length) roles.push("tourist");
    const activeRole = target.activeRole === invite.role ? (roles.includes("tourist") ? "tourist" : roles[0]!) : target.activeRole;
    await ctx.db.patch("profiles", target._id, { roles, activeRole });
    await ctx.db.patch("accountInvites", inviteId, { status: "access_removed" });
    await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "user.invited_role_removed", entity: "profiles", entityId: target._id, detail: invite.role });
    return null;
  },
});

export const recordClerkRevocation = internalMutation({
  args: { inviteId: v.id("accountInvites"), complete: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { inviteId, complete }) => {
    const invite = await ctx.db.get("accountInvites", inviteId);
    if (invite?.status === "revoked") await ctx.db.patch("accountInvites", inviteId, { clerkRevocation: complete ? "complete" : "failed" });
    return null;
  },
});

export const revokeClerkInvitation = internalAction({
  args: { inviteId: v.id("accountInvites"), clerkInvitationId: v.string(), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const secret = env.CLERK_SECRET_KEY;
    let complete = false;
    if (secret) {
      try {
        const response = await fetch(`https://api.clerk.com/v1/invitations/${encodeURIComponent(args.clerkInvitationId)}/revoke`, {
          method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15_000),
        });
        complete = response.ok || response.status === 404;
        if (response.status === 400) {
          const error = await response.json() as { errors?: { code?: string }[] };
          complete = error.errors?.some(({ code }) => code === "invitation_already_revoked") === true;
        }
      } catch {
        // A scheduled retry is safe because an already-revoked link counts as success.
      }
    }
    if (!complete && secret && args.attempt < 3) {
      await ctx.scheduler.runAfter(60_000 * args.attempt, internal.adminUsers.revokeClerkInvitation, { ...args, attempt: args.attempt + 1 });
    } else {
      await ctx.runMutation(internal.adminUsers.recordClerkRevocation, { inviteId: args.inviteId, complete });
    }
    return null;
  },
});

/** Free listings (no owner yet) an invite can hand to their owner (G-05), by name. */
export const freeListings = query({
  args: { kind: v.union(v.literal("resort"), v.literal("restaurant")) },
  returns: v.array(v.object({ id: v.string(), name: v.string() })),
  handler: async (ctx, { kind }) => {
    const actor = await requirePermission(ctx, "data:browse");
    const rows = kind === "resort"
      ? await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", actor.tenantId).eq("ownerId", null)).take(300)
      : (await Promise.all((["pending", "approved", "suspended"] as const).map((status) => ctx.db.query("restaurants")
        .withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", actor.tenantId).eq("status", status)).take(300)))).flat().filter((r) => r.ownerId === null);
    return rows.map((r) => ({ id: r._id as string, name: r.name })).sort((a, b) => a.name.localeCompare(b.name));
  },
});
