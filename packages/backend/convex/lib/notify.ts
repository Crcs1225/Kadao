import type { Role } from "@kadao/core";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { addNotification } from "./notifications";

const MAX_STAFF_PER_ROLE = 200;

/**
 * Notice to the staff (in the app and by email) of a tenant whose active role is one of `roles` (not suspended).
 * Reads only those roles' profiles through the role index, never every tourist of the town.
 */
export async function notifyActiveRoles(ctx: MutationCtx, tenantId: Id<"tenants">, roles: readonly Role[], title: string, body: string, staffQueue?: Doc<"notifications">["staffQueue"], sms = false) {
  for (const role of new Set(roles)) {
    const staff = await ctx.db.query("profiles")
      .withIndex("by_tenantId_and_activeRole", (q) => q.eq("tenantId", tenantId).eq("activeRole", role))
      .take(MAX_STAFF_PER_ROLE);
    for (const p of staff) {
      if (!p.suspended) await addNotification(ctx, { tenantId, profileId: p._id, title, body, email: true, sms, ...(staffQueue ? { staffQueue } : {}) });
    }
  }
}
