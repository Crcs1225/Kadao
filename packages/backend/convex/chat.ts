import { RETENTION_DAYS } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission, requireProfile } from "./lib/auth";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { chatThread } from "./schema";
import { inTown, requireInTown, requireNotAboutMe } from "./lib/town";

/**
 * Booking chat (decided 2026-12-09). Each chat belongs to one booking and has two people: the tourist
 * and the other side (the ride's driver, the resort's owner, the restaurant's owner). It opens when
 * there is someone on the other side and closes about a day after the booking ends; it can always be
 * read by its two people. Messages are deleted after 90 days. Kadao staff can read a chat only after
 * one of the two reports it, and each look is written to the audit log.
 */

export type ChatThread = Infer<typeof chatThread>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const CHAT_MAX_LENGTH = 1000;
const SHOWN = 100;
/** A burst guard: at most this many messages per person per chat in a minute. */
const MAX_PER_MINUTE = 10;
/** No new phone alert while the other side keeps typing (one per burst). */
const ALERT_QUIET_MS = 5 * 60_000;

export const threadKey = (t: ChatThread) => `${t.kind}:${t.id}`;

/**
 * Public functions take the booking id as a plain string: it arrives from links and notifications, so a
 * malformed id must answer "unavailable" instead of failing argument validation and crashing the screen.
 */
const chatThreadArg = v.object({
  kind: v.union(v.literal("ride"), v.literal("stay"), v.literal("order"), v.literal("event")),
  id: v.string(),
});
type ChatThreadArg = Infer<typeof chatThreadArg>;

function parseThread(ctx: QueryCtx, t: ChatThreadArg): ChatThread | null {
  switch (t.kind) {
    case "ride": { const id = ctx.db.normalizeId("bookings", t.id); return id && { kind: "ride", id }; }
    case "stay": { const id = ctx.db.normalizeId("resortBookings", t.id); return id && { kind: "stay", id }; }
    case "order": { const id = ctx.db.normalizeId("restaurantOrders", t.id); return id && { kind: "order", id }; }
    case "event": { const id = ctx.db.normalizeId("restaurantEvents", t.id); return id && { kind: "event", id }; }
  }
}

/** Midnight that ends a Manila calendar day (YYYY-MM-DD), in ms. */
const endOfManilaDay = (day: string) => Date.parse(`${day}T00:00:00+08:00`) + DAY;

type Party = { profileId: Id<"profiles">; name: string };
type Resolved = {
  tenantId: Id<"tenants">;
  title: string;
  tourist: Party;
  other: Party | null;
  otherRole: "driver" | "resort" | "restaurant";
  open: boolean;
  closedReason: string | null;
  bookingId: Id<"bookings"> | null;
  /** Messages before this belong to a driver who no longer has the ride: the new driver must not read them. */
  since: number;
};

const firstName = (p: Doc<"profiles"> | null) => p?.name.split(" ")[0] || "Guest";

async function resolve(ctx: QueryCtx, t: ChatThread, now: number): Promise<Resolved | null> {
  switch (t.kind) {
    case "ride": {
      const b = await ctx.db.get("bookings", t.id);
      if (!b) return null;
      const driver = b.driverId ? await ctx.db.get("drivers", b.driverId) : null;
      const driverProfile = driver ? await ctx.db.get("profiles", driver.profileId) : null;
      const touristProfile = await ctx.db.get("profiles", b.touristId);
      const rideDay = b.pickupAt ?? b.assignedAt ?? b._creationTime;
      const live = b.status === "accepted" || b.status === "in_progress";
      const recentlyDone = b.status === "completed" && now < rideDay + 36 * HOUR;
      const open = driverProfile !== null && (live || recentlyDone);
      return {
        tenantId: b.tenantId, title: b.dropoffName ?? b.destinationSlug ?? "Your ride", bookingId: b._id, since: driverProfile ? b.assignedAt ?? 0 : 0,
        tourist: { profileId: b.touristId, name: firstName(touristProfile) },
        other: driverProfile ? { profileId: driverProfile._id, name: firstName(driverProfile) } : null,
        otherRole: "driver", open,
        closedReason: open ? null : !driverProfile ? "Chat opens when a driver accepts your ride." : "This ride has ended, so the chat is closed.",
      };
    }
    case "stay": {
      const s = await ctx.db.get("resortBookings", t.id);
      if (!s || !s.touristId) return null;
      const resort = await ctx.db.get("resorts", s.resortId);
      const touristProfile = await ctx.db.get("profiles", s.touristId);
      const owner = resort?.ownerId ? await ctx.db.get("profiles", resort.ownerId) : null;
      const active = s.status === "requested" || s.status === "confirmed" || s.status === "inquiry";
      const until = s.completedAt !== undefined ? s.completedAt + DAY : endOfManilaDay(s.checkOut) + DAY;
      const open = owner !== null && active && now < until;
      return {
        tenantId: s.tenantId, title: resort?.name ?? "Your stay", bookingId: null, since: 0,
        tourist: { profileId: s.touristId, name: firstName(touristProfile) },
        other: owner && resort ? { profileId: owner._id, name: resort.name } : null,
        otherRole: "resort", open,
        closedReason: open ? null : !owner ? "This place has no account on Kadao." : !active ? "This request is closed, so the chat is closed." : "This stay has ended, so the chat is closed.",
      };
    }
    case "order": {
      const o = await ctx.db.get("restaurantOrders", t.id);
      if (!o) return null;
      const r = await ctx.db.get("restaurants", o.restaurantId);
      const touristProfile = await ctx.db.get("profiles", o.touristId);
      const owner = r?.ownerId ? await ctx.db.get("profiles", r.ownerId) : null;
      // An unpaid order never reached the restaurant; a no-show is over.
      const active = !["pending_payment", "declined", "expired", "cancelled", "no_show"].includes(o.status);
      const open = owner !== null && active && now < endOfManilaDay(o.date) + DAY;
      return {
        tenantId: o.tenantId, title: `${r?.name ?? "Restaurant"} · order ${o.code}`, bookingId: null, since: 0,
        tourist: { profileId: o.touristId, name: firstName(touristProfile) },
        other: owner && r ? { profileId: owner._id, name: r.name } : null,
        otherRole: "restaurant", open,
        closedReason: open ? null : !owner ? "This restaurant has no account on Kadao." : !active ? "This order is closed, so the chat is closed." : "This order is done, so the chat is closed.",
      };
    }
    case "event": {
      const e = await ctx.db.get("restaurantEvents", t.id);
      if (!e) return null;
      const r = await ctx.db.get("restaurants", e.restaurantId);
      const touristProfile = await ctx.db.get("profiles", e.touristId);
      const owner = r?.ownerId ? await ctx.db.get("profiles", r.ownerId) : null;
      const active = e.status === "requested" || e.status === "accepted";
      const open = owner !== null && active && now < endOfManilaDay(e.date) + DAY;
      return {
        tenantId: e.tenantId, title: `${r?.name ?? "Restaurant"} · ${e.occasion}`, bookingId: null, since: 0,
        tourist: { profileId: e.touristId, name: firstName(touristProfile) },
        other: owner && r ? { profileId: owner._id, name: r.name } : null,
        otherRole: "restaurant", open,
        closedReason: open ? null : !owner ? "This place has no account on Kadao." : !active ? "This inquiry is closed, so the chat is closed." : "This event is over, so the chat is closed.",
      };
    }
  }
}

/** The chat and which side the signed-in person is on, or null unless they are one of its two people. */
async function findMyChat(ctx: QueryCtx, raw: ChatThreadArg, now: number) {
  const me = await requireProfile(ctx);
  if (me.suspended) throw new ConvexError({ code: "forbidden" });
  const thread = parseThread(ctx, raw);
  if (!thread) return null;
  const chat = await resolve(ctx, thread, now);
  if (!inTown(chat, me)) return null;
  const side = chat.tourist.profileId === me._id ? "tourist" : chat.other?.profileId === me._id ? "other" : null;
  return side ? { me, chat, side, thread } as const : null;
}

/** Like findMyChat, for writes: refuses with chat_not_found. */
async function myChat(ctx: QueryCtx, raw: ChatThreadArg, now: number) {
  const found = await findMyChat(ctx, raw, now);
  if (!found) throw new ConvexError({ code: "chat_not_found" });
  return found;
}

/** The chat's messages between its two people now, newest first. */
const messagesOf = (ctx: QueryCtx, key: string, since: number) =>
  ctx.db.query("chatMessages").withIndex("by_threadKey", (q) => q.eq("threadKey", key).gte("_creationTime", since)).order("desc");

async function lastReadAt(ctx: QueryCtx, key: string, profileId: Id<"profiles">) {
  const row = await ctx.db.query("chatReads").withIndex("by_threadKey_and_profileId", (q) => q.eq("threadKey", key).eq("profileId", profileId)).unique();
  return row?.readAt ?? 0;
}

async function blockOf(ctx: QueryCtx, blockerId: Id<"profiles">, blockedId: Id<"profiles">) {
  return await ctx.db.query("chatBlocks").withIndex("by_blockerId_and_blockedId", (q) => q.eq("blockerId", blockerId).eq("blockedId", blockedId)).unique();
}

/** The chat with its latest messages (oldest first). `now` is passed by the client so the result stays cacheable. */
export const thread = query({
  args: { thread: chatThreadArg, now: v.number() },
  handler: async (ctx, args) => {
    // null: not this person's chat, or no such booking (the screen says "unavailable").
    const found = await findMyChat(ctx, args.thread, args.now);
    if (!found) return null;
    const { me, chat, side, thread } = found;
    const key = threadKey(thread);
    const recent = await messagesOf(ctx, key, chat.since).take(SHOWN);
    const counterpart = side === "tourist" ? chat.other : chat.tourist;
    const [byMe, byThem] = counterpart
      ? await Promise.all([blockOf(ctx, me._id, counterpart.profileId), blockOf(ctx, counterpart.profileId, me._id)])
      : [null, null];
    return {
      title: chat.title,
      withName: counterpart?.name ?? null,
      withRole: side === "tourist" ? chat.otherRole : ("tourist" as const),
      open: chat.open && !byMe && !byThem,
      closedReason: byMe ? "You blocked this person. Unblock them to send messages." : chat.open && byThem ? "You cannot send messages in this chat." : chat.closedReason,
      blockedByMe: byMe !== null,
      messages: recent.reverse().map((m) => ({ _id: m._id, mine: m.senderId === me._id, body: m.body, at: m._creationTime })),
      theyReadAt: counterpart ? await lastReadAt(ctx, key, counterpart.profileId) : 0,
    };
  },
});

/** Unread messages in one chat for the signed-in person (for the chat button's badge). */
export const unread = query({
  args: { thread: chatThreadArg },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    const thread = parseThread(ctx, args.thread);
    if (!thread) return 0;
    const key = threadKey(thread);
    const readAt = await lastReadAt(ctx, key, me._id);
    const recent = await ctx.db.query("chatMessages").withIndex("by_threadKey", (q) => q.eq("threadKey", key).gt("_creationTime", readAt)).take(20);
    const theirs = recent.filter((m) => m.senderId !== me._id);
    if (theirs.length === 0) return 0;
    // Only the chat's own people get a count (no error: the button just shows no badge).
    const chat = await resolve(ctx, thread, 0);
    if (!chat || (chat.tourist.profileId !== me._id && chat.other?.profileId !== me._id)) return 0;
    return theirs.filter((m) => m._creationTime >= chat.since).length;
  },
});

/** Recent conversations for the signed-in person, including previously read chats. */
export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const [reads, notices] = await Promise.all([
      ctx.db.query("chatReads").withIndex("by_profileId_and_readAt", (q) => q.eq("profileId", me._id)).order("desc").take(30),
      ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(80),
    ]);
    const keys = new Set(reads.map((read) => read.threadKey));
    for (const notice of notices) if (notice.chat) keys.add(threadKey(notice.chat));
    const rows = await Promise.all([...keys].slice(0, 40).map(async (key) => {
      const [kind, id] = key.split(":");
      if (!id || (kind !== "ride" && kind !== "stay" && kind !== "order" && kind !== "event")) return null;
      const found = await findMyChat(ctx, { kind, id }, 0);
      if (!found) return null;
      const { chat, side, thread } = found;
      const latest = await messagesOf(ctx, key, chat.since).first();
      if (!latest) return null;
      const counterpart = side === "tourist" ? chat.other : chat.tourist;
      const readAt = await lastReadAt(ctx, key, me._id);
      return {
        id: key, subject: thread, name: counterpart?.name ?? "Conversation", context: chat.title,
        preview: latest.body, unread: latest.senderId !== me._id && latest._creationTime > readAt, at: latest._creationTime,
      };
    }));
    return rows.filter((row) => row !== null).sort((a, b) => b.at - a.at);
  },
});

export const send = mutation({
  args: { thread: chatThreadArg, body: v.string() },
  returns: v.id("chatMessages"),
  handler: async (ctx, args) => {
    const now = Date.now();
    const { me, chat, side, thread } = await myChat(ctx, args.thread, now);
    if (!chat.open) throw new ConvexError({ code: "chat_closed" });
    const to = side === "tourist" ? chat.other : chat.tourist;
    if (to && ((await blockOf(ctx, me._id, to.profileId)) || (await blockOf(ctx, to.profileId, me._id)))) throw new ConvexError({ code: "chat_blocked" });
    const body = args.body.trim();
    if (body.length === 0 || body.length > CHAT_MAX_LENGTH) throw new ConvexError({ code: "invalid_chat_message" });
    const key = threadKey(thread);
    const recent = await ctx.db.query("chatMessages").withIndex("by_threadKey", (q) => q.eq("threadKey", key).gt("_creationTime", now - 60_000)).take(50);
    if (recent.filter((m) => m.senderId === me._id).length >= MAX_PER_MINUTE) throw new ConvexError({ code: "chat_too_fast" });
    const previous = await messagesOf(ctx, key, chat.since).first();
    const id = await ctx.db.insert("chatMessages", { tenantId: chat.tenantId, threadKey: key, senderId: me._id, body });
    await markRead(ctx, key, me._id, now);
    // One alert per burst: skip it when my previous message here was moments ago.
    const burst = previous !== null && previous.senderId === me._id && now - previous._creationTime < ALERT_QUIET_MS;
    if (to && !burst) {
      const from = side === "tourist" ? chat.tourist.name : chat.other!.name;
      await addNotification(ctx, {
        tenantId: chat.tenantId, profileId: to.profileId, type: "booking",
        title: `Message from ${from}`, body: body.length > 120 ? `${body.slice(0, 117)}…` : body,
        bookingId: chat.bookingId, chat: thread,
      });
    }
    return id;
  },
});

async function markRead(ctx: MutationCtx, key: string, profileId: Id<"profiles">, at: number) {
  const row = await ctx.db.query("chatReads").withIndex("by_threadKey_and_profileId", (q) => q.eq("threadKey", key).eq("profileId", profileId)).unique();
  if (row) {
    if (row.readAt < at) await ctx.db.patch("chatReads", row._id, { readAt: at });
  } else await ctx.db.insert("chatReads", { threadKey: key, profileId, readAt: at });
}

/** Called when the chat is on screen and a new message arrives. */
export const markThreadRead = mutation({
  args: { thread: chatThreadArg },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const { me, thread } = await myChat(ctx, args.thread, now);
    await markRead(ctx, threadKey(thread), me._id, now);
    return null;
  },
});

/**
 * Block or unblock the other person (app store rule for person-to-person messages): neither can send the other a chat
 * message in any booking. The booking itself, SOS and Kadao's own notices are not affected.
 */
export const setBlocked = mutation({
  args: { thread: chatThreadArg, blocked: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, chat, side, thread } = await myChat(ctx, args.thread, Date.now());
    const them = side === "tourist" ? chat.other : chat.tourist;
    if (!them) throw new ConvexError({ code: "chat_not_found" });
    const existing = await blockOf(ctx, me._id, them.profileId);
    if (args.blocked === (existing !== null)) return null;
    if (existing) await ctx.db.delete("chatBlocks", existing._id);
    else await ctx.db.insert("chatBlocks", { blockerId: me._id, blockedId: them.profileId });
    await audit(ctx, { tenantId: chat.tenantId, actorId: me._id, action: args.blocked ? "chat.block" : "chat.unblock", entity: "profiles", entityId: them.profileId, detail: threadKey(thread) });
    return null;
  },
});

/** Report a chat (harassment, a request to pay outside Kadao…): Kadao staff can then read it. */
export const report = mutation({
  args: { thread: chatThreadArg, reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, chat, thread } = await myChat(ctx, args.thread, Date.now());
    const reason = args.reason.trim();
    if (reason.length < 5 || reason.length > 500) throw new ConvexError({ code: "invalid_chat_report" });
    const key = threadKey(thread);
    const open = await ctx.db.query("chatReports").withIndex("by_threadKey", (q) => q.eq("threadKey", key)).take(20);
    if (open.some((r) => r.status === "open" && r.reporterId === me._id)) throw new ConvexError({ code: "chat_already_reported" });
    const id = await ctx.db.insert("chatReports", { tenantId: chat.tenantId, thread, threadKey: key, reporterId: me._id, reason, status: "open" });
    await audit(ctx, { tenantId: chat.tenantId, actorId: me._id, action: "chat.report", entity: "chatReports", entityId: id, detail: key });
    await notifyActiveRoles(ctx, chat.tenantId, ["admin", "super_admin"], "Chat reported", `${chat.title}: ${reason.slice(0, 120)}`);
    return null;
  },
});

// ───────────────────────── staff ─────────────────────────

/** Reported chats waiting for a decision (newest first). The messages are opened one report at a time. */
export const reportsPage = query({
  args: { status: v.union(v.literal("open"), v.literal("closed")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const result = await ctx.db.query("chatReports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25) });
    const page = await Promise.all(result.page.map(async (r) => {
      const chat = await resolve(ctx, r.thread, Date.now());
      const reporter = await ctx.db.get("profiles", r.reporterId);
      return { _id: r._id, at: r._creationTime, title: chat?.title ?? r.threadKey, kind: r.thread.kind, reason: r.reason, reporter: reporter?.name ?? "Deleted account", resolution: r.resolution ?? null };
    }));
    return { ...result, page };
  },
});

/** Open a reported chat's messages. A mutation so every look is written to the audit log. */
export const readReported = mutation({
  args: { reportId: v.id("chatReports") },
  handler: async (ctx, { reportId }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const report = await ctx.db.get("chatReports", reportId);
    requireInTown(report, me, "chat_not_found");
    const chat = await resolve(ctx, report.thread, Date.now());
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "chat.read_reported", entity: "chatReports", entityId: reportId, detail: report.threadKey });
    const rows = await ctx.db.query("chatMessages").withIndex("by_threadKey", (q) => q.eq("threadKey", report.threadKey)).order("desc").take(300);
    const names = new Map<Id<"profiles">, string>();
    if (chat) {
      names.set(chat.tourist.profileId, `${chat.tourist.name} (tourist)`);
      if (chat.other) names.set(chat.other.profileId, `${chat.other.name} (${chat.otherRole})`);
    }
    // Staff see the whole chat, so messages of a driver who gave the ride back carry that driver's name.
    for (const { senderId } of rows) {
      if (!names.has(senderId)) names.set(senderId, `${firstName(await ctx.db.get("profiles", senderId))} (earlier ${chat?.otherRole ?? "person"})`);
    }
    return {
      title: chat?.title ?? report.threadKey,
      messages: rows.reverse().map((m) => ({ _id: m._id, from: names.get(m.senderId) ?? "Unknown", body: m.body, at: m._creationTime, reporter: m.senderId === report.reporterId })),
    };
  },
});

export const closeReport = mutation({
  args: { reportId: v.id("chatReports"), resolution: v.string() },
  returns: v.null(),
  handler: async (ctx, { reportId, resolution }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const report = await ctx.db.get("chatReports", reportId);
    requireInTown(report, me, "chat_not_found");
    if (report.status === "closed") return null;
    const chat = await resolve(ctx, report.thread, Date.now());
    requireNotAboutMe(me, report.reporterId, chat?.tourist.profileId, chat?.other?.profileId);
    const text = resolution.trim();
    if (text.length < 3 || text.length > 500) throw new ConvexError({ code: "invalid_chat_report" });
    await ctx.db.patch("chatReports", reportId, { status: "closed", resolution: text, closedBy: me._id });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "chat.close_report", entity: "chatReports", entityId: reportId, detail: text });
    // The note itself can name the other person, so it stays with the staff: the reporter only hears that Kadao looked at it.
    await addNotification(ctx, {
      tenantId: report.tenantId, profileId: report.reporterId, title: "Your chat report was reviewed",
      body: "Kadao read the chat and closed your report. Write to support@kadao.app if you need more help.",
    });
    return null;
  },
});

/** Daily: delete chat messages older than 90 days, a batch at a time. */
export const purgeOldMessages = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - RETENTION_DAYS.chatMessages * DAY;
    const old = await ctx.db.query("chatMessages").withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff)).take(500);
    for (const m of old) await ctx.db.delete("chatMessages", m._id);
    if (old.length === 500) await ctx.scheduler.runAfter(0, internal.chat.purgeOldMessages, {});
    return null;
  },
});
