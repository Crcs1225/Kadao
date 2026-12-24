import { paginationOptsValidator } from "convex/server";
import { dayText, feeProblems, FEE_SETTINGS, formatFee, OPS_DEFAULTS, SHOWN_FEES, type FeeValues, type Permission } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission, requireProfile } from "./lib/auth";
import { notifyActiveRoles } from "./lib/notify";
import { isStayDate } from "./lib/stayInventory";
import { feeScheduleInForce, settingsInForce } from "./lib/tenant";
import { localDate } from "./lib/time";
import { feeValues } from "./schema";
import { addNotification } from "./lib/notifications";

/**
 * Kadao's own fees per service (decided 2026-12-01). The super admin drafts a new schedule with a
 * reason; a Super Admin publishes it. From its effective
 * date it applies to new bookings; bookings already made keep the fee they were quoted.
 */

/** The super admin (drafts), the LGU (approves) and the admin (reads) see the fee schedules. */
async function requireFeeViewer(ctx: QueryCtx) {
  const me = await requireProfile(ctx);
  const allowed: Permission[] = ["fees:edit", "fees:approve", "report:view_lgu"];
  for (const p of allowed) {
    const ok = await requirePermission(ctx, p).then(() => true, () => false);
    if (ok) return me;
  }
  throw new ConvexError({ code: "forbidden" });
}

const notifyRole = (ctx: MutationCtx, tenantId: Id<"tenants">, role: Doc<"profiles">["activeRole"], title: string, body: string) =>
  notifyActiveRoles(ctx, tenantId, [role], title, body);

/** Every fee, with the ones added later filled in for schedules saved before them. */
const complete = (fees: Doc<"feeSchedules">["fees"]): FeeValues => ({ ...OPS_DEFAULTS.fees, ...Object.fromEntries(Object.entries(fees).filter(([, v]) => v !== undefined)) } as FeeValues);

const summary = (fees: FeeValues) => SHOWN_FEES.map((f) => `${f.label} ${formatFee(f, fees[f.key])}`).join(", ");

async function row(ctx: QueryCtx, s: Doc<"feeSchedules">) {
  const [by, decider] = await Promise.all([ctx.db.get("profiles", s.proposedBy), s.decidedBy ? ctx.db.get("profiles", s.decidedBy) : null]);
  return {
    version: s.version, effectiveFrom: s.effectiveFrom, fees: complete(s.fees), status: s.status, reason: s.reason, note: s.note ?? null,
    proposedBy: by?.name ?? "Unknown", proposedAt: s._creationTime, decidedBy: decider?.name ?? null, decidedAt: s.decidedAt ?? null,
  };
}

async function feeSummary(ctx: QueryCtx, me: Doc<"profiles">) {
  const tenant = await ctx.db.get("tenants", me.tenantId);
  if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
  const today = localDate(Date.now());
  const inForce = await settingsInForce(ctx, tenant, today).catch((error: unknown) => {
    if (error instanceof ConvexError && error.data?.code === "no_settings_in_force") return null;
    throw error;
  });
  const fees = inForce ? Object.fromEntries(FEE_SETTINGS.map((f) => [f.key, inForce.config.fees[f.key]])) as FeeValues : null;
  const pending = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_status", (q) =>
    q.eq("tenantId", me.tenantId).eq("status", "pending")).first();
  // Published and its date has come. Bookings use it only once operations settings are in force too.
  const published = await feeScheduleInForce(ctx, me.tenantId, today);
  return {
    published: published ? { version: published.version, effectiveFrom: published.effectiveFrom, fees: complete(published.fees) } : null,
    inForce: inForce && fees ? { fees, version: inForce.feeVersion } : null,
    pendingVersion: pending?.version ?? null,
    pending: pending ? { fees: complete(pending.fees), effectiveFrom: pending.effectiveFrom } : null,
    canPropose: await requirePermission(ctx, "fees:edit").then(() => true, () => false),
    canApprove: await requirePermission(ctx, "fees:approve").then(() => true, () => false),
  };
}

/** The fees in force and pending draft are independent of history pagination. */
export const adminSummary = query({
  args: {},
  handler: async (ctx) => feeSummary(ctx, await requireFeeViewer(ctx)),
});

export const history = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const me = await requireFeeViewer(ctx);
    const result = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.max(1, Math.min(30, Math.floor(paginationOpts.numItems) || 10)), maximumRowsRead: 60, maximumBytesRead: 1024 * 1024 });
    return { ...result, page: await Promise.all(result.page.map((s) => row(ctx, s))) };
  },
});

/** Compatibility for clients that still request the combined fee page during rollout. */
export const page = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireFeeViewer(ctx);
    const current = await feeSummary(ctx, me);
    if (!current.inForce) throw new ConvexError({ code: "no_settings_in_force" });
    const docs = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").take(30);
    return { ...current, versions: await Promise.all(docs.map((d) => row(ctx, d))) };
  },
});

/** Super admin: draft new fees with a reason. One draft waits for the LGU at a time. */
export const propose = mutation({
  args: { effectiveFrom: v.string(), fees: feeValues, reason: v.string() },
  returns: v.object({ version: v.number() }),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fees:edit");
    if (!isStayDate(args.effectiveFrom)) throw new ConvexError({ code: "invalid_date" });
    if (args.effectiveFrom < localDate(Date.now())) throw new ConvexError({ code: "effective_date_in_past" });
    const fees = complete(args.fees);
    const problems = feeProblems(fees);
    const first = Object.keys(problems)[0];
    if (first) throw new ConvexError({ code: "invalid_setting", setting: first, problem: problems[first as keyof typeof problems] });
    const reason = args.reason.trim();
    if (reason.length < 5 || reason.length > 500) throw new ConvexError({ code: "invalid_reason" });
    const pending = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "pending")).first();
    if (pending) throw new ConvexError({ code: "fee_change_pending", version: pending.version });
    const latest = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").first();
    const version = (latest?.version ?? 0) + 1;
    await ctx.db.insert("feeSchedules", { tenantId: me.tenantId, version, effectiveFrom: args.effectiveFrom, fees, status: "pending", reason, proposedBy: me._id });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fees.propose", entity: "feeSchedules", entityId: String(version), detail: `from ${args.effectiveFrom}: ${summary(fees)}. ${reason}` });
    await notifyRole(ctx, me.tenantId, "super_admin", "Kadao fees to publish", `New Kadao fees from ${dayText(args.effectiveFrom, true)} wait for publication: ${summary(fees)}.`);
    return { version };
  },
});

async function pendingSchedule(ctx: MutationCtx, permission: Permission, version: number) {
  const me = await requirePermission(ctx, permission);
  const s = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId).eq("version", version)).unique();
  if (!s) throw new ConvexError({ code: "fee_schedule_not_found" });
  if (s.status !== "pending") throw new ConvexError({ code: "fee_schedule_decided" });
  return { me, s };
}

/** LGU: approve the drafted fees, optionally with the resolution number. Never retroactive. */
export const approve = mutation({
  args: { version: v.number(), resolutionRef: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, s } = await pendingSchedule(ctx, "fees:approve", args.version);
    const ref = args.resolutionRef?.trim() ?? "";
    if (ref.length > 80) throw new ConvexError({ code: "invalid_approval_ref" });
    const today = localDate(Date.now());
    const effectiveFrom = s.effectiveFrom < today ? today : s.effectiveFrom;
    await ctx.db.patch("feeSchedules", s._id, { status: "approved", decidedBy: me._id, decidedAt: Date.now(), effectiveFrom, ...(ref ? { note: ref } : {}) });
    await audit(ctx, { tenantId: s.tenantId, actorId: me._id, action: "fees.publish", entity: "feeSchedules", entityId: String(s.version), detail: `from ${effectiveFrom}${ref ? `, ref ${ref}` : ""}` });
    await addNotification(ctx, { tenantId: s.tenantId, profileId: s.proposedBy, title: "Kadao fees published", body: `A Super Admin published the fees from ${dayText(effectiveFrom, true)}: ${summary(complete(s.fees))}.` });
    return null;
  },
});

/** LGU: send the draft back with a reason. The super admin can draft again. */
export const reject = mutation({
  args: { version: v.number(), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, s } = await pendingSchedule(ctx, "fees:approve", args.version);
    const note = args.note.trim();
    if (note.length < 3 || note.length > 500) throw new ConvexError({ code: "invalid_reason" });
    await ctx.db.patch("feeSchedules", s._id, { status: "rejected", decidedBy: me._id, decidedAt: Date.now(), note });
    await audit(ctx, { tenantId: s.tenantId, actorId: me._id, action: "fees.reject", entity: "feeSchedules", entityId: String(s.version), detail: note });
    await addNotification(ctx, { tenantId: s.tenantId, profileId: s.proposedBy, title: "Kadao fee draft sent back", body: `The fee draft from ${dayText(s.effectiveFrom, true)} was sent back: ${note}` });
    return null;
  },
});

/** Super admin: withdraw a draft the LGU has not decided yet. */
export const withdraw = mutation({
  args: { version: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, s } = await pendingSchedule(ctx, "fees:edit", args.version);
    await ctx.db.patch("feeSchedules", s._id, { status: "rejected", decidedBy: me._id, decidedAt: Date.now(), note: "Withdrawn by Kadao" });
    await audit(ctx, { tenantId: s.tenantId, actorId: me._id, action: "fees.withdraw", entity: "feeSchedules", entityId: String(s.version) });
    return null;
  },
});
