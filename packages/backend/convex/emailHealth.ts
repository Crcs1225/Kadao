import { vEmailEvent, vEmailId } from "@convex-dev/resend";
import { ConvexError, v } from "convex/values";

import { env, internalMutation, mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { emailBudget, usageKeys, usageOf } from "./lib/emailBudget";
import { emailSettingsProblems } from "./lib/emailSettings";

/**
 * Email health on Platform Health (decided 2026-12-14): is Resend set up, how much of the daily and monthly
 * budget is used, and what happened to the latest emails (delivered, bounced) from Resend's webhook.
 */

const DAY = 24 * 60 * 60 * 1000;
const RECENT = 20;

const maskAddress = (to: string) => {
  const [name = "", domain = ""] = to.split("@");
  return `${name.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, name.length - 2)))}@${domain}`;
};

export const status = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "data:browse");
    const budget = await emailBudget(ctx);
    const keys = usageKeys();
    const [day, month] = await Promise.all([usageOf(ctx, keys.day), usageOf(ctx, keys.month)]);
    const recent = await ctx.db.query("emailLog").withIndex("by_at").order("desc").take(RECENT);
    const week = await ctx.db.query("emailLog").withIndex("by_at", (q) => q.gte("at", Date.now() - 7 * DAY)).take(1500);
    const usage = (row: typeof day) => ({
      total: row?.total ?? 0,
      kinds: { invite: row?.invite ?? 0, code: row?.code ?? 0, notice: row?.notice ?? 0, inquiry: row?.inquiry ?? 0, report: row?.report ?? 0 },
    });
    return {
      problems: emailSettingsProblems(env),
      webhook: Boolean(env.RESEND_WEBHOOK_SECRET),
      budget,
      today: usage(day),
      month: usage(month),
      week: { sent: week.length, bounced: week.filter((e) => e.bounced).length, failed: week.filter((e) => e.status === "failed").length },
      recent: recent.map((e) => ({ _id: e._id, at: e.at, kind: e.kind, to: maskAddress(e.to), subject: e.subject, status: e.status, bounced: e.bounced })),
    };
  },
});

const limit = (value: number, min: number, max: number, field: string) => {
  if (!Number.isInteger(value) || value < min || value > max) throw new ConvexError({ code: "invalid_value", field, reason: `a whole number from ${min} to ${max}` });
  return value;
};

/** Change the limits (for example after upgrading the Resend plan). */
export const setBudget = mutation({
  args: { dailyLimit: v.number(), monthlyLimit: v.number(), inquiryDaily: v.number(), perBusinessDaily: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "data:edit");
    const next = {
      dailyLimit: limit(args.dailyLimit, 10, 100_000, "dailyLimit"),
      monthlyLimit: limit(args.monthlyLimit, 100, 3_000_000, "monthlyLimit"),
      inquiryDaily: limit(args.inquiryDaily, 0, 100_000, "inquiryDaily"),
      perBusinessDaily: limit(args.perBusinessDaily, 1, 1000, "perBusinessDaily"),
    };
    if (next.inquiryDaily > next.dailyLimit) throw new ConvexError({ code: "invalid_value", field: "inquiryDaily", reason: "not more than the daily limit" });
    const row = await ctx.db.query("emailBudget").first();
    if (row) await ctx.db.patch("emailBudget", row._id, next);
    else await ctx.db.insert("emailBudget", next);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "email.set_budget", entity: "emailBudget", entityId: row?._id ?? "new", detail: JSON.stringify(next) });
    return null;
  },
});

/** Resend's delivery report (webhook → component → here): keeps the log's status and bounce flag. */
const STAGE: Record<string, number> = { queued: 0, sent: 1, delivery_delayed: 2, delivered: 3, bounced: 4, complained: 4, failed: 4 };

export const onEmailEvent = internalMutation({
  args: { id: vEmailId, event: vEmailEvent },
  returns: v.null(),
  handler: async (ctx, { id, event }) => {
    const row = await ctx.db.query("emailLog").withIndex("by_emailId", (q) => q.eq("emailId", id)).unique();
    if (!row) return null;
    const status = event.type.replace(/^email\./, "");
    if (status === "opened" || status === "clicked") return null;
    // Resend's reports can arrive out of order: a late "sent" or "delayed" never replaces a final one.
    if ((STAGE[status] ?? 1) < (STAGE[row.status] ?? 1)) return null;
    await ctx.db.patch("emailLog", row._id, { status, ...(status === "bounced" || status === "complained" ? { bounced: true } : {}) });
    // A bounced invite flags the access request it answers, so an admin checks the address (G-03, G-05).
    if (status === "bounced" && row.inviteId) {
      const invite = await ctx.db.get("accountInvites", row.inviteId);
      const lead = invite?.leadId ? await ctx.db.get("partnerLeads", invite.leadId) : null;
      if (lead && lead.status === "invited") await ctx.db.patch("partnerLeads", lead._id, { inviteBounced: true });
    }
    return null;
  },
});
