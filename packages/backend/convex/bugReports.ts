import {
  BUG_STATUS_LABEL, bugReportProblems, isBugClosed, MAX_BUG_REPLY, MAX_BUG_REPORTS_PER_DAY, manilaDate, RETENTION_DAYS } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { adminListPage, matches } from "./lib/adminPages";
import { audit } from "./lib/audit";
import { optionalProfile, requirePermission, requireProfile } from "./lib/auth";
import { deleteBugReport, deleteBugReportsOf } from "./lib/bugReports";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { privateMediaUrl } from "./lib/privateMedia";
import { DAY_MS } from "./lib/time";
import { inTown, requireInTown } from "./lib/town";
import { attachOwnedUpload } from "./media";
import { bugSeverity, bugStatus } from "./schema";

const MY_REPORTS = 20;
const PURGE_BATCH = 100;

/** Reports this account may still send today (Manila day). */
async function leftToday(ctx: QueryCtx, reporterId: Id<"profiles">) {
  const dayStart = Date.parse(`${manilaDate(Date.now())}T00:00:00+08:00`);
  const today = await ctx.db.query("bugReports").withIndex("by_reporterId", (q) => q.eq("reporterId", reporterId).gte("_creationTime", dayStart)).take(MAX_BUG_REPORTS_PER_DAY);
  return MAX_BUG_REPORTS_PER_DAY - today.length;
}

/** Any signed-in account, whatever its role: testers are tourists, drivers and owners alike. */
export const submit = mutation({
  args: {
    whatHappened: v.string(), steps: v.string(), expected: v.string(), severity: bugSeverity,
    phoneModel: v.string(), appVersion: v.string(), photoIds: v.array(v.id("_storage")),
  },
  returns: v.null(),
  handler: async (ctx, { photoIds, severity, ...text }) => {
    const me = await requireProfile(ctx);
    const fields = bugReportProblems({ ...text, screenshots: photoIds.length });
    if (fields.length) throw new ConvexError({ code: "invalid_details", fields });
    if ((await leftToday(ctx, me._id)) <= 0) throw new ConvexError({ code: "bug_report_limit" });
    for (const id of photoIds) await attachOwnedUpload(ctx, id, me._id, "bug_report");
    await ctx.db.insert("bugReports", {
      tenantId: me.tenantId, reporterId: me._id, status: "new", severity, photoIds,
      whatHappened: text.whatHappened.trim(), steps: text.steps.trim(), expected: text.expected.trim(),
      phoneModel: text.phoneModel.trim(), appVersion: text.appVersion.trim(),
    });
    // Staff notices also go by email: only for a tester who is stuck. The rest wait in the "Needs you now" list.
    if (severity === "blocked") {
      await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "A tester can't continue", `${text.whatHappened.trim().slice(0, 200)} Open Bug reports to answer.`);
    }
    return null;
  },
});

/** The signed-in person's own reports with Kadao's answers, or null when signed out or not set up yet. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return null;
    const rows = await ctx.db.query("bugReports").withIndex("by_reporterId", (q) => q.eq("reporterId", me._id)).order("desc").take(MY_REPORTS);
    return {
      left: await leftToday(ctx, me._id),
      reports: rows.map((r) => ({ _id: r._id, _creationTime: r._creationTime, whatHappened: r.whatHappened, severity: r.severity, status: r.status, reply: r.reply ?? null })),
    };
  },
});

async function adminRow(ctx: QueryCtx, r: Doc<"bugReports">) {
  const reporter = await ctx.db.get("profiles", r.reporterId);
  return {
    _id: r._id, _creationTime: r._creationTime, whatHappened: r.whatHappened, severity: r.severity, status: r.status,
    phoneModel: r.phoneModel, appVersion: r.appVersion, photoCount: r.photoIds.length, reporterName: reporter?.name ?? "Kadao user",
  };
}

export const list = query({
  args: { paginationOpts: paginationOptsValidator, status: v.optional(bugStatus), severity: v.optional(bugSeverity), search: v.optional(v.string()) },
  handler: async (ctx, { paginationOpts, status, severity, search }) => {
    const { tenantId } = await requirePermission(ctx, "dispute:resolve");
    const table = ctx.db.query("bugReports");
    const reports = status && severity
      ? table.withIndex("by_tenantId_and_status_and_severity", (q) => q.eq("tenantId", tenantId).eq("status", status).eq("severity", severity))
      : status
        ? table.withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", status))
        : severity
          ? table.withIndex("by_tenantId_and_severity", (q) => q.eq("tenantId", tenantId).eq("severity", severity))
          : table.withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId));
    return await adminListPage<"bugReports", Awaited<ReturnType<typeof adminRow>>>(reports.order("desc"), paginationOpts, {
      narrowed: Boolean(search?.trim()),
      rows: (docs) => Promise.all(docs.map((r) => adminRow(ctx, r))),
      keep: (r) => matches(search, r.whatHappened, r.reporterName, r.phoneModel, r.appVersion),
    });
  },
});

export const detail = query({
  args: { reportId: v.id("bugReports") },
  handler: async (ctx, { reportId }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const r = await ctx.db.get("bugReports", reportId);
    if (!inTown(r, me)) return null;
    return {
      ...(await adminRow(ctx, r)), steps: r.steps, expected: r.expected, reply: r.reply ?? null,
      photoUrls: (await Promise.all(r.photoIds.map((id) => privateMediaUrl(ctx, id)))).filter((url): url is string => url !== null),
    };
  },
});

/** Set the status and the reply the tester sees. An empty reply takes the old one away. */
export const update = mutation({
  args: { reportId: v.id("bugReports"), status: bugStatus, reply: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const report = await ctx.db.get("bugReports", args.reportId);
    requireInTown(report, me, "report_not_found");
    const reply = args.reply.trim();
    if (reply.length > MAX_BUG_REPLY) throw new ConvexError({ code: "report_too_long" });
    const newStatus = args.status !== report.status;
    const newReply = reply !== (report.reply ?? "");
    if (!newStatus && !newReply) return null;
    await ctx.db.patch("bugReports", report._id, {
      status: args.status, reply: reply || undefined,
      closedAt: isBugClosed(args.status) ? report.closedAt ?? Date.now() : undefined,
    });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "bug_report.update", entity: "bugReports", entityId: report._id, detail: `${BUG_STATUS_LABEL[args.status]}${newReply && reply ? `: ${reply.slice(0, 300)}` : ""}` });
    // Putting a report back to New, or only taking a reply away, is not news for the tester.
    if ((newStatus && args.status !== "new") || (newReply && reply)) {
      await addNotification(ctx, {
        tenantId: report.tenantId, profileId: report.reporterId, title: `Your problem report: ${BUG_STATUS_LABEL[args.status]}`,
        body: `"${report.whatHappened.slice(0, 80)}${report.whatHappened.length > 80 ? "…" : ""}"${newReply && reply ? ` Kadao says: ${reply}` : ""}`,
      });
    }
    return null;
  },
});

export const purgeDeletedAccount = internalMutation({
  args: { reporterId: v.id("profiles") },
  returns: v.null(),
  handler: async (ctx, { reporterId }) => {
    if ((await ctx.db.get("profiles", reporterId))?.deletedAt !== undefined) await deleteBugReportsOf(ctx, reporterId);
    return null;
  },
});

/** Daily job (crons.ts): the retention the privacy policy promises. */
export const purgeOld = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - RETENTION_DAYS.closedBugReports * DAY_MS;
    const old = await ctx.db.query("bugReports").withIndex("by_closedAt", (q) => q.gt("closedAt", 0).lt("closedAt", cutoff)).take(PURGE_BATCH);
    for (const report of old) await deleteBugReport(ctx, report);
    if (old.length === PURGE_BATCH) await ctx.scheduler.runAfter(0, internal.bugReports.purgeOld, {});
    return null;
  },
});
