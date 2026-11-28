import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Append one row to the audit log (who changed what). `actorId` null = automatic (system) action. */
export async function audit(
  ctx: MutationCtx,
  entry: { tenantId: Id<"tenants">; actorId: Id<"profiles"> | null; action: string; entity: string; entityId: string; detail?: string },
) {
  await ctx.db.insert("auditLog", { ...entry, detail: entry.detail ?? "" });
}
