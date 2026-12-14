import { v } from "convex/values";

import { internalMutation } from "./_generated/server";
import { audit } from "./lib/audit";

/**
 * Staff-only (CLI): rename a pickup point or destination, or change its description, without the admin pages.
 * Used to take the old TODA wording out of stored place names (rides are private charters, decided 2026-12-07).
 *   npx convex run placeNames:rename '{"table":"terminals","id":"…","name":"Poblacion Town Center"}'
 */
export const rename = internalMutation({
  args: {
    table: v.union(v.literal("terminals"), v.literal("destinations")),
    id: v.string(),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, { table, id, name, description }) => {
    const docId = ctx.db.normalizeId(table, id);
    if (!docId) throw new Error(`No ${table} row with id ${id}`);
    const doc = await ctx.db.get(docId);
    if (!doc) throw new Error(`No ${table} row with id ${id}`);
    const newName = name?.trim();
    const newDescription = description?.trim();
    if (newName === "" || (name === undefined && description === undefined)) throw new Error("Give a non-empty name and/or a description");
    const patch: { name?: string; description?: string } = {};
    if (newName) patch.name = newName;
    if (newDescription !== undefined) {
      if (table !== "destinations") throw new Error("Only destinations have a description");
      patch.description = newDescription;
    }
    await ctx.db.patch(docId, patch);
    await audit(ctx, { tenantId: doc.tenantId, actorId: null, action: "place.rename", entity: table, entityId: docId, detail: `${doc.name} → ${patch.name ?? doc.name}${patch.description !== undefined ? " (description changed)" : ""}` });
    return { from: doc.name, to: patch.name ?? doc.name };
  },
});
