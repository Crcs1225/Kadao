import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";

import { components } from "./_generated/api";
import { env, mutation, query } from "./_generated/server";
import { emailSettingsProblems } from "./lib/emailSettings";
import { role } from "./schema";
import { optionalProfile, requireProfile } from "./lib/auth";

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
    const p = await optionalProfile(ctx);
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
