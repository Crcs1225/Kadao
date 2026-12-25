import { clerkIssuer } from "./authEnvironment";
import { can, type Permission, type Role } from "@kadao/core";
import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * Every public function that touches user data starts here.
 * The caller is always derived from the session — never from an argument.
 */
export async function requireProfile(ctx: QueryCtx, options?: { allowPendingOnboarding?: boolean; allowSuspended?: boolean }): Promise<Doc<"profiles">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError({ code: "not_signed_in" });
  const profile = await signedInProfile(ctx);
  if (profile === null) throw new ConvexError({ code: "profile_missing" });
  if (profile.suspended && !options?.allowSuspended) throw new ConvexError({ code: "suspended" });
  if (profile.onboardingPending && !options?.allowPendingOnboarding) {
    throw new ConvexError({ code: "onboarding_required" });
  }
  return profile;
}

/** Require the caller's active role to hold a permission (see packages/core/src/roles.ts). */
export async function requirePermission(ctx: QueryCtx, permission: Permission): Promise<Doc<"profiles">> {
  const profile = await requireProfile(ctx);
  if (!can(profile.activeRole as Role, permission)) {
    throw new ConvexError({ code: "forbidden", permission, role: profile.activeRole });
  }
  return profile;
}

/** For queries that should render "signed out" rather than throw. */
/** The signed-in profile with access to member features, or null. */
export async function optionalProfile(ctx: QueryCtx): Promise<Doc<"profiles"> | null> {
  const profile = await signedInProfile(ctx);
  return profile?.suspended || profile?.onboardingPending ? null : profile;
}

/** The signed-in profile even when suspended: only for showing the account its own status. */
export async function signedInProfile(ctx: QueryCtx): Promise<Doc<"profiles"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const clerkProfile = await ctx.db.query("profiles")
    .withIndex("by_clerkTokenIdentifier", (q) => q.eq("clerkTokenIdentifier", identity.tokenIdentifier)).unique();
  if (clerkProfile) return clerkProfile;
  if (identity.issuer === clerkIssuer()) return null;
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  return await ctx.db.query("profiles").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
}
