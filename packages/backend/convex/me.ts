import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";

import { components } from "./_generated/api";
import { env, mutation, query } from "./_generated/server";
import { emailSettingsProblems } from "./lib/emailSettings";
import { role } from "./schema";
import { requireProfile, signedInProfile } from "./lib/auth";

const DEFAULT_TENANT = "bolinao";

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
      phone: null,
      roles: ["tourist"],
      activeRole: "tourist",
      suspended: false,
    });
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
      tenantSlug: tenant?.slug ?? DEFAULT_TENANT,
      tenantName: tenant?.name ?? "",
    };
  },
});

/** Switch between roles the user already holds (never grants a new role). */
export const switchRole = mutation({
  args: { role },
  handler: async (ctx, args) => {
    const p = await requireProfile(ctx);
    if (!p.roles.includes(args.role)) throw new ConvexError({ code: "role_not_held", role: args.role });
    await ctx.db.patch("profiles", p._id, { activeRole: args.role });
    return null;
  },
});

/** Public: which sign-in methods this deployment offers (a hosted demo may run without email). */
export const signInOptions = query({
  args: {},
  returns: v.object({ email: v.boolean() }),
  handler: async () => ({ email: emailSettingsProblems(env).length === 0 }),
});

// ───────────────────────── personal details ─────────────────────────

const PH_MOBILE = /^(\+639|09)\d{9}$/;
const cleanPhone = (s: string) => s.replace(/[\s()-]/g, "");

function ageOn(birthday: string, today: string) {
  const [by, bm, bd] = birthday.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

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

const blankToNull = <T extends Record<string, string>>(o: T | null) => (o && Object.values(o).some((x) => x.trim()) ? o : null);

/**
 * Save personal details. Name and mobile are needed for bookings; birthday, address and an
 * emergency contact are optional (the emergency contact is who Kadao calls after an SOS).
 */
export const updateDetails = mutation({
  args: {
    name: v.string(),
    phone: v.string(),
    birthday: v.union(v.string(), v.null()),
    address: v.union(v.object({ street: v.string(), city: v.string(), province: v.string() }), v.null()),
    emergencyContact: v.union(v.object({ name: v.string(), relationship: v.string(), phone: v.string() }), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const problems: string[] = [];
    const name = args.name.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) problems.push("name");
    const phone = cleanPhone(args.phone);
    if (phone && !PH_MOBILE.test(phone)) problems.push("phone");
    const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
    const birthday = args.birthday?.trim() || null;
    if (birthday && (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || Number.isNaN(Date.parse(birthday)) || ageOn(birthday, today) < 13 || ageOn(birthday, today) > 120)) problems.push("birthday");
    const address = blankToNull(args.address);
    if (address && (address.street.trim().length > 160 || address.city.trim().length < 2 || address.city.trim().length > 80 || address.province.trim().length < 2 || address.province.trim().length > 80)) problems.push("address");
    const contact = blankToNull(args.emergencyContact);
    const contactPhone = contact ? cleanPhone(contact.phone) : "";
    if (contact && (contact.name.trim().length < 2 || contact.name.trim().length > 80 || contact.relationship.trim().length > 40 || !PH_MOBILE.test(contactPhone))) problems.push("emergencyContact");
    if (problems.length) throw new ConvexError({ code: "invalid_details", fields: problems });
    await ctx.db.patch("profiles", me._id, {
      name, phone: phone || null, birthday: birthday ?? undefined,
      address: address ? { street: address.street.trim(), city: address.city.trim(), province: address.province.trim() } : undefined,
      emergencyContact: contact ? { name: contact.name.trim(), relationship: contact.relationship.trim(), phone: contactPhone } : undefined,
    });
    return null;
  },
});

export const generatePhotoUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireProfile(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Set or remove the account photo (JPG/PNG/WebP under 5 MB). The old photo is deleted. */
export const setPhoto = mutation({
  args: { photoId: v.union(v.id("_storage"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { photoId }) => {
    const me = await requireProfile(ctx);
    if (photoId) {
      const meta = await ctx.db.system.get("_storage", photoId);
      if (!meta || !/^image\/(jpeg|png|webp)$/.test(meta.contentType ?? "") || meta.size > 5 * 1024 * 1024) throw new ConvexError({ code: "invalid_photo" });
    }
    if (me.photoId && me.photoId !== photoId) await ctx.storage.delete(me.photoId);
    await ctx.db.patch("profiles", me._id, { photoId: photoId ?? undefined });
    return null;
  },
});
