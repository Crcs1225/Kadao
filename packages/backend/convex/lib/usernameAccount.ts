import { ConvexError } from "convex/values";

import { components } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** An account staff make for someone: a username and a starter password (the person changes it). */
export async function createUsernameAccount(ctx: MutationCtx, a: {
  tenantId: Doc<"profiles">["tenantId"]; username: string; password: string; name: string; phone: string | null; role: Doc<"profiles">["activeRole"];
}) {
  const username = a.username.trim().toLowerCase();
  const name = a.name.trim();
  if (!/^[a-z0-9_]{3,32}$/.test(username) || !name || name.length > 80 || a.password.length < 12 || a.password.length > 72) {
    throw new ConvexError({ code: "invalid_new_account" });
  }
  const reserved = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).first();
  const existing = await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username });
  if (reserved || existing) throw new ConvexError({ code: "driver_username_taken" });

  const userId = await ctx.db.insert("users", {});
  const handle = await ctx.runMutation(components.authUsername.public.setUsername, { userId, username });
  if (!handle.success) throw new ConvexError({ code: "invalid_new_account" });
  const credential = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, { userId, password: a.password, minimumLength: 12 });
  if (!credential.success) throw new ConvexError({ code: "invalid_new_account" });
  return await ctx.db.insert("profiles", { tenantId: a.tenantId, userId, username, name, phone: a.phone, roles: [a.role], activeRole: a.role, suspended: false });
}
