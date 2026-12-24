import { leadSource, RETENTION_DAYS } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { env, internalMutation, mutation, query } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { spendBotPass } from "./lib/botPass";
import { purgeDailyCounters, takeDailySlot } from "./lib/dailyCounter";
import { emailBody, RESERVED, sendCountedEmail } from "./lib/emailBudget";
import { tenantBySlug } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";

const DESTINATIONS = ["stays", "food", "rides"] as const;
const subject = "Your Bolinao Weekend Guide";
const site = () => (env.SITE_URL ?? "https://kadao.app").replace(/\/$/, "");
const counter = (destination: (typeof DESTINATIONS)[number]) => `weekend_guide_${destination}`;

export const request = mutation({
  args: {
    tenantSlug: v.string(), email: v.string(), marketing: v.boolean(), website: v.optional(v.string()),
    attribution: v.optional(v.object({ source: v.string(), medium: v.string(), campaign: v.union(v.string(), v.null()) })),
  },
  handler: async (ctx, args) => {
    if (args.website) return null;
    const email = args.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || RESERVED.test(email)) {
      throw new ConvexError({ code: "invalid_details", fields: ["email"] });
    }
    await spendBotPass(ctx, "notify", email);
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (tenant.slug !== "bolinao") throw new ConvexError({ code: "waitlist_unavailable" });
    const now = Date.now();
    const row = await ctx.db.query("weekendGuideLeads").withIndex("by_tenantId_and_email", (q) =>
      q.eq("tenantId", tenant._id).eq("email", email)).unique();
    const existing = row && row.expiresAt > now ? row : null;
    if (existing && existing.sentAt > now - DAY_MS && (!args.marketing || existing.marketingRequestedAt)) return null;
    if (!(await takeDailySlot(ctx, tenant._id, "weekend_guide_email", localDate(now), 20))) {
      throw new ConvexError({ code: "waitlist_busy" });
    }
    const token = existing?.token ?? crypto.randomUUID().replaceAll("-", "");
    const marketingRequestedAt = existing?.marketingRequestedAt ?? (args.marketing ? now : undefined);
    const marketingConfirmedAt = existing?.marketingConfirmedAt;
    const manageUrl = `${site()}/weekend-guide/email?token=${token}`;
    const mail = emailBody(subject, [
      "Your two-day Bolinao itinerary is ready. It covers Patar, the lighthouse, town and the falls, with a budget checklist.",
      ...(args.marketing && !marketingConfirmedAt ? ["You asked for occasional Kadao updates. Confirm that choice in your email preferences."] : []),
    ], { label: "Open the guide", url: `${site()}/weekend-guide/read` },
    { label: "Manage email preferences or remove your address", url: manageUrl },
    { path: "/landing/hero-beach.jpg", alt: "Waves on a sandy beach at sunset" });
    if (!(await sendCountedEmail(ctx, { kind: "notice", to: email, subject, ...mail }))) {
      throw new ConvexError({ code: "waitlist_unavailable" });
    }
    const ref = args.attribution && leadSource(args.attribution, null, null);
    const values = {
      sentAt: now, expiresAt: marketingConfirmedAt ? marketingConfirmedAt + RETENTION_DAYS.weekendGuideUpdates * DAY_MS : now + RETENTION_DAYS.weekendGuide * DAY_MS,
      token, marketingRequestedAt, marketingConfirmedAt,
      attributionExpiresAt: ref ? now + RETENTION_DAYS.weekendGuide * DAY_MS : undefined,
      source: ref?.source, medium: ref?.medium, campaign: ref?.campaign ?? undefined,
    };
    if (row) await ctx.db.patch("weekendGuideLeads", row._id, values);
    else await ctx.db.insert("weekendGuideLeads", { tenantId: tenant._id, email, ...values });
    return null;
  },
});

export const manage = mutation({
  args: { token: v.string(), action: v.union(v.literal("confirm"), v.literal("remove")) },
  handler: async (ctx, { token, action }) => {
    if (!/^[0-9a-f]{32}$/.test(token)) return false;
    const row = await ctx.db.query("weekendGuideLeads").withIndex("by_token", (q) => q.eq("token", token)).unique();
    const now = Date.now();
    if (!row || row.expiresAt <= now) return false;
    if (action === "remove") await ctx.db.delete("weekendGuideLeads", row._id);
    else if (!row.marketingRequestedAt) return false;
    else if (!row.marketingConfirmedAt) await ctx.db.patch("weekendGuideLeads", row._id, {
      marketingConfirmedAt: now, expiresAt: now + RETENTION_DAYS.weekendGuideUpdates * DAY_MS,
    });
    return true;
  },
});

export const click = mutation({
  args: { tenantSlug: v.string(), destination: v.union(v.literal("stays"), v.literal("food"), v.literal("rides")) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (tenant.slug === "bolinao") await takeDailySlot(ctx, tenant._id, counter(args.destination), localDate(Date.now()), 2000);
  },
});

export const metrics = query({
  args: { since: v.string() },
  handler: async (ctx, { since }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const sinceMs = Date.parse(since);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !Number.isFinite(sinceMs)) throw new ConvexError({ code: "invalid_details" });
    const leads = await ctx.db.query("weekendGuideLeads").withIndex("by_tenantId_and_sentAt", (q) =>
      q.eq("tenantId", me.tenantId).gte("sentAt", sinceMs - 8 * 3600_000)).take(1000);
    const clicks = await Promise.all(DESTINATIONS.map(async (destination) => {
      const rows = await ctx.db.query("dailyCounters").withIndex("by_tenantId_and_key_and_day", (q) =>
        q.eq("tenantId", me.tenantId).eq("key", counter(destination)).gte("day", since)).order("desc").take(31);
      return { destination, count: rows.reduce((total, row) => total + row.count, 0) };
    }));
    const sources = new Map<string, number>();
    for (const lead of leads) {
      const label = lead.source ? [lead.source, lead.medium, lead.campaign].filter(Boolean).join(" / ") : "No attribution";
      sources.set(label, (sources.get(label) ?? 0) + 1);
    }
    return {
      leads: leads.length,
      confirmed: leads.filter((lead) => lead.marketingConfirmedAt !== undefined).length,
      clicks,
      sources: Array.from(sources, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    };
  },
});

export const purge = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const rows = await ctx.db.query("weekendGuideLeads").withIndex("by_expiresAt", (q) => q.lte("expiresAt", now)).take(500);
    for (const row of rows) await ctx.db.delete("weekendGuideLeads", row._id);
    const expiredAttribution = await ctx.db.query("weekendGuideLeads").withIndex("by_attributionExpiresAt", (q) =>
      q.gt("attributionExpiresAt", undefined).lte("attributionExpiresAt", now)).take(500);
    for (const row of expiredAttribution) await ctx.db.patch("weekendGuideLeads", row._id, {
      attributionExpiresAt: undefined, source: undefined, medium: undefined, campaign: undefined,
    });
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", "bolinao")).unique();
    if (!tenant) return;
    await purgeDailyCounters(ctx, tenant._id, "weekend_guide_email", localDate(now - DAY_MS));
    for (const destination of DESTINATIONS) {
      await purgeDailyCounters(ctx, tenant._id, counter(destination), localDate(now - 31 * DAY_MS));
    }
  },
});
