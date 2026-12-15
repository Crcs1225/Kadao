import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission } from "./lib/auth";

/**
 * P1-17: the activity (audit) log for admins. Newest first, filterable by area (the changed
 * table), by who did it (a person or the system) and by time. Read-only: nothing can edit it.
 */

/** Readable names for the actions written by `audit()`. Unknown actions show their code. */
const ACTION_LABELS: Record<string, string> = {
  "settings.create_version": "New settings version",
  "service.launch_changed": "Service availability changed",
  "fares.create_draft": "Fare draft created",
  "fares.update_draft": "Fare draft edited",
  "fares.approve": "Fare table approved",
  "driver.create_account": "Driver account created",
  "partner.applied": "Applied to work with Kadao",
  "partner.approved": "Application approved",
  "partner.declined": "Application declined",
  "partner.created": "Partner account created",
  "driver.photo_changed": "Driver changed their photo",
  "driver.set_status": "Driver status changed",
  "driver.auto_suspend": "Driver paused after a serious report",
  "resort.set_permit": "Resort permit set",
  "guide.set_status": "Guide status changed",
  "report.resolve": "Report resolved",
  "data.create": "Record created",
  "data.update": "Record edited",
  "data.delete": "Record deleted",
  "data.reveal": "Hidden field viewed",
  "role.grant": "Role granted",
  "user.reveal_details": "Personal details viewed",
  "user.update_details": "Profile details updated",
  "refund.sent": "Cash-out sent",
  "refund.rejected": "Cash-out declined",
  "restaurant.set_status": "Restaurant status changed",
  "restaurant.set_location": "Restaurant map pin changed",
};

const filters = {
  /** Matches the action, area, record id, details or who did it (within each page read). */
  search: v.optional(v.string()),
  entity: v.optional(v.string()),
  /** A profile id, or "system" for automatic actions. */
  actor: v.optional(v.string()),
  /** Inclusive range in ms since epoch. */
  from: v.optional(v.number()),
  to: v.optional(v.number()),
};

type Filters = { search?: string; entity?: string; actor?: string; from?: number; to?: number };

function logQuery(ctx: QueryCtx, tenantId: Id<"tenants">, f: Filters) {
  if (f.from !== undefined && f.to !== undefined && f.from > f.to) throw new ConvexError({ code: "invalid_range" });
  let actorId: Id<"profiles"> | null | undefined;
  if (f.actor === "system") actorId = null;
  else if (f.actor) {
    const id = ctx.db.normalizeId("profiles", f.actor);
    if (!id) throw new ConvexError({ code: "invalid_actor" });
    actorId = id;
  }
  return ctx.db
    .query("auditLog")
    .withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId))
    .order("desc")
    .filter((q) =>
      q.and(
        f.entity ? q.eq(q.field("entity"), f.entity) : true,
        actorId !== undefined ? q.eq(q.field("actorId"), actorId) : true,
        f.from !== undefined ? q.gte(q.field("_creationTime"), f.from) : true,
        f.to !== undefined ? q.lte(q.field("_creationTime"), f.to) : true,
      ),
    );
}

async function withActors(ctx: QueryCtx, rows: Doc<"auditLog">[]) {
  const names = new Map<string, { name: string; username: string } | null>();
  for (const row of rows) {
    if (row.actorId && !names.has(row.actorId)) {
      const p = await ctx.db.get("profiles", row.actorId);
      names.set(row.actorId, p ? { name: p.name, username: p.username } : null);
    }
  }
  return rows.map((row) => ({
    _id: row._id,
    at: row._creationTime,
    action: row.action,
    label: ACTION_LABELS[row.action] ?? row.action,
    entity: row.entity,
    entityId: row.entityId,
    detail: row.detail,
    actor: row.actorId === null ? { kind: "system" as const, name: "System", username: null } : { kind: "person" as const, name: names.get(row.actorId)?.name ?? "Deleted account", username: names.get(row.actorId)?.username ?? null },
  }));
}

type ActivityRow = Awaited<ReturnType<typeof withActors>>[number];

function matchesSearch(search: string | undefined, row: ActivityRow) {
  const needle = search?.trim().toLowerCase();
  if (!needle) return true;
  return [row.label, row.action, row.entity, row.entityId, row.detail, row.actor.name, row.actor.username ?? ""].some((v) => v.toLowerCase().includes(needle));
}

export const page = query({
  args: { paginationOpts: paginationOptsValidator, ...filters },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "audit:view");
    const { paginationOpts, ...f } = args;
    const result = await logQuery(ctx, me.tenantId, f).paginate(paginationOpts);
    const rows = await withActors(ctx, result.page);
    return { ...result, page: rows.filter((row) => matchesSearch(f.search, row)) };
  },
});

const EXPORT_CAP = 5000;

/** Up to EXPORT_CAP matching rows for a CSV download. */
export const exportRows = query({
  args: filters,
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "audit:view");
    const rows = await logQuery(ctx, me.tenantId, args).take(EXPORT_CAP + 1);
    const named = await withActors(ctx, rows.slice(0, EXPORT_CAP));
    return { rows: named.filter((row) => matchesSearch(args.search, row)), truncated: rows.length > EXPORT_CAP };
  },
});

/** Choices for the filters: the areas that appear in the log and the people who act in it. */
export const filterOptions = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "audit:view");
    const recent = await ctx.db.query("auditLog").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).order("desc").take(1000);
    const entities = [...new Set(recent.map((r) => r.entity))].sort();
    const actors: { id: string; name: string }[] = [];
    const seen = new Set<string>();
    for (const r of recent) {
      if (r.actorId && !seen.has(r.actorId)) {
        seen.add(r.actorId);
        const p = await ctx.db.get("profiles", r.actorId);
        if (p) actors.push({ id: p._id, name: p.name });
      }
    }
    return { entities, actors: actors.sort((a, b) => a.name.localeCompare(b.name)) };
  },
});
