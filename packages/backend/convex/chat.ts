import { CHAT_RETENTION_MS, CHAT_TYPING_MS, chatClosesAt } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireProfile } from "./lib/auth";
import { attachOwnedUpload } from "./media";
import { chatAttachment, chatReaction, chatSubject } from "./schema";

type Subject = Infer<typeof chatSubject>;

/**
 * Public functions take the booking id as a plain string: it arrives from deep links, so a malformed
 * id must answer "unavailable" (null) instead of failing argument validation and crashing the screen.
 */
const subjectArg = v.object({
  kind: v.union(v.literal("stay"), v.literal("order"), v.literal("event")),
  id: v.string(),
});
type SubjectArg = Infer<typeof subjectArg>;

function resolveSubject(ctx: QueryCtx, raw: SubjectArg): Subject | null {
  if (raw.kind === "stay") {
    const id = ctx.db.normalizeId("resortBookings", raw.id);
    return id ? { kind: "stay", id } : null;
  }
  if (raw.kind === "order") {
    const id = ctx.db.normalizeId("restaurantOrders", raw.id);
    return id ? { kind: "order", id } : null;
  }
  const id = ctx.db.normalizeId("restaurantEvents", raw.id);
  return id ? { kind: "event", id } : null;
}

const messageLabel = (message: Doc<"chatMessages">) => (message.removed ? "Message removed" :
  message.text || (message.attachment?.type === "voice" ? "Voice note" : "Photo")).slice(0, 120);

/** The booking behind a chat, with the moment the chat stops accepting messages. */
async function bookingFor(ctx: QueryCtx, subject: Subject) {
  if (subject.kind === "stay") {
    const booking = await ctx.db.get("resortBookings", subject.id);
    return booking && {
      booking, businessId: booking.resortId,
      closesAt: chatClosesAt({ kind: "stay", status: booking.status, checkOut: booking.checkOut, completedAt: booking.completedAt }),
    };
  }
  if (subject.kind === "order") {
    const booking = await ctx.db.get("restaurantOrders", subject.id);
    return booking && {
      booking, businessId: booking.restaurantId,
      closesAt: chatClosesAt({ kind: "order", status: booking.status, date: booking.date, servedAt: booking.phaseAt?.served }),
    };
  }
  const booking = await ctx.db.get("restaurantEvents", subject.id);
  return booking && {
    booking, businessId: booking.restaurantId,
    closesAt: chatClosesAt({ kind: "event", status: booking.status, date: booking.date, completedAt: booking.completedAt }),
  };
}

async function participants(ctx: QueryCtx, subject: Subject, profile: Doc<"profiles">) {
  const found = await bookingFor(ctx, subject);
  if (!found) return null;
  const { booking, closesAt } = found;
  if (booking.tenantId !== profile.tenantId || !booking.touristId) return null;
  const business = subject.kind === "stay"
    ? await ctx.db.get("resorts", found.businessId as Id<"resorts">)
    : await ctx.db.get("restaurants", found.businessId as Id<"restaurants">);
  if (!business?.ownerId || business.ownerId === booking.touristId) return null;
  const customer = profile._id === booking.touristId && profile.activeRole === "tourist";
  const owner = profile._id === business.ownerId && profile.activeRole === (subject.kind === "stay" ? "resort" : "restaurant");
  if (!customer && !owner) return null;
  const counterpart = await ctx.db.get("profiles", customer ? business.ownerId : booking.touristId);
  if (!counterpart || counterpart.suspended) return null;
  return {
    customerId: booking.touristId, ownerId: business.ownerId, role: customer ? "customer" as const : "owner" as const,
    counterpart: customer ? business.name : counterpart.name,
    listing: !customer ? null : subject.kind === "stay"
      ? { kind: "stay" as const, id: found.businessId }
      : { kind: "restaurant" as const, id: found.businessId },
    photoId: customer
      ? ("profilePhotoId" in business ? business.profilePhotoId : "photoId" in business ? business.photoId : undefined)
      : counterpart.photoId,
    otherId: counterpart._id,
    context: subject.kind === "stay" ? "Stay booking" : subject.kind === "order" ? "Food order" : "Event inquiry",
    closesAt,
  };
}

async function conversation(ctx: QueryCtx, raw: SubjectArg) {
  const profile = await requireProfile(ctx);
  const subject = resolveSubject(ctx, raw);
  if (!subject) return null;
  const people = await participants(ctx, subject, profile);
  if (!people) return null;
  const thread = await ctx.db.query("chatThreads").withIndex("by_subject_id_and_ownerId",
    (q) => q.eq("subject.id", subject.id).eq("ownerId", people.ownerId)).unique();
  return { subject, profile, people, thread: thread?.customerId === people.customerId ? thread : null };
}

/** Writing is allowed only while the booking's chat window is open (server-enforced). */
function requireOpen(closesAt: number | null) {
  if (closesAt !== null && Date.now() >= closesAt) throw new ConvexError({ code: "chat_closed" });
}

export const details = query({
  args: { subject: subjectArg },
  handler: async (ctx, { subject }) => {
    const value = await conversation(ctx, subject);
    if (!value) return null;
    const { people, profile, thread } = value;
    return {
      name: people.counterpart, context: people.context, me: profile._id, threadId: thread?._id ?? null,
      listing: people.listing, photoUrl: people.photoId ? await ctx.storage.getUrl(people.photoId) : null,
      otherReadAt: (people.role === "customer" ? thread?.ownerReadAt : thread?.customerReadAt) ?? 0,
      /** null: open until the booking ends. The app compares this with its own clock. */
      closesAt: people.closesAt,
    };
  },
});

/** Kept separate from `details` so typing pings only re-run this tiny query. */
export const typingUntil = query({
  args: { threadId: v.id("chatThreads") },
  handler: async (ctx, { threadId }) => {
    const profile = await requireProfile(ctx);
    const thread = await ctx.db.get("chatThreads", threadId);
    if (!thread || (thread.customerId !== profile._id && thread.ownerId !== profile._id)) return 0;
    const otherId = thread.customerId === profile._id ? thread.ownerId : thread.customerId;
    const typing = await ctx.db.query("chatTyping").withIndex("by_threadId_and_profileId",
      (q) => q.eq("threadId", threadId).eq("profileId", otherId)).unique();
    return typing?.expiresAt ?? 0;
  },
});

export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx);
    const threads = profile.activeRole === "tourist"
      ? await ctx.db.query("chatThreads").withIndex("by_customerId_and_lastMessageAt", (q) => q.eq("customerId", profile._id)).order("desc").take(40)
      : await ctx.db.query("chatThreads").withIndex("by_ownerId_and_lastMessageAt", (q) => q.eq("ownerId", profile._id)).order("desc").take(40);
    const visible = await Promise.all(threads.map(async (thread) => {
      const people = await participants(ctx, thread.subject, profile);
      if (!people || people.customerId !== thread.customerId || people.ownerId !== thread.ownerId) return null;
      // Threads written before the preview copy existed fall back to reading their newest message.
      const latest = thread.lastPreview === undefined
        ? await ctx.db.query("chatMessages").withIndex("by_threadId", (q) => q.eq("threadId", thread._id)).order("desc").first()
        : null;
      const preview = thread.lastPreview ?? (latest ? messageLabel(latest) : "");
      const senderId = thread.lastSenderId ?? latest?.senderId;
      const lastAt = latest?._creationTime ?? thread.lastMessageAt;
      const readAt = people.role === "customer" ? thread.customerReadAt : thread.ownerReadAt;
      return {
        id: thread._id, subject: thread.subject, name: people.counterpart, context: people.context, preview,
        unread: !!preview && senderId !== undefined && senderId !== profile._id && lastAt > (readAt ?? 0),
      };
    }));
    return visible.filter((entry) => entry !== null);
  },
});

export const messages = query({
  args: { subject: subjectArg, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { subject, paginationOpts }) => {
    const value = await conversation(ctx, subject);
    if (!value?.thread) return { page: [], isDone: true, continueCursor: "" };
    const thread = value.thread;
    const result = await ctx.db.query("chatMessages").withIndex("by_threadId", (q) => q.eq("threadId", thread._id))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 40) });
    const page = await Promise.all(result.page.map(async (message) => {
      const quoted = message.replyTo ? await ctx.db.get("chatMessages", message.replyTo) : null;
      return {
        id: message._id, at: message._creationTime, mine: message.senderId === value.profile._id,
        text: message.removed ? "" : message.text, removed: message.removed ?? false,
        quote: quoted && quoted.threadId === thread._id ? messageLabel(quoted) : null,
        attachment: message.attachment && !message.removed ? {
          type: message.attachment.type, url: await ctx.storage.getUrl(message.attachment.id),
        } : null,
        reaction: (value.people.role === "customer" ? message.customerReaction : message.ownerReaction) ?? null,
        otherReaction: (value.people.role === "customer" ? message.ownerReaction : message.customerReaction) ?? null,
      };
    }));
    return { ...result, page };
  },
});

export const send = mutation({
  args: { subject: subjectArg, clientId: v.string(), text: v.string(), replyTo: v.optional(v.id("chatMessages")), attachment: v.optional(chatAttachment) },
  handler: async (ctx, { subject: raw, clientId, text, replyTo, attachment }) => {
    const value = await conversation(ctx, raw);
    if (!value) throw new ConvexError({ code: "chat_unavailable" });
    const clean = text.trim();
    if ((!clean && !attachment) || clean.length > 2000 || !/^[a-zA-Z0-9_-]{1,80}$/.test(clientId)) {
      throw new ConvexError({ code: "invalid_chat_message" });
    }
    const { people, profile, thread, subject } = value;
    // A retried send returns the stored message even if the window closed in between.
    if (thread) {
      const existing = await ctx.db.query("chatMessages").withIndex("by_threadId_and_senderId_and_clientId",
        (q) => q.eq("threadId", thread._id).eq("senderId", profile._id).eq("clientId", clientId)).unique();
      if (existing) return existing._id;
    }
    requireOpen(people.closesAt);
    if (replyTo) {
      const target = await ctx.db.get("chatMessages", replyTo);
      if (!thread || target?.threadId !== thread._id || target.removed) throw new ConvexError({ code: "chat_unavailable" });
    }
    const now = Date.now();
    const threadId = thread?._id ?? await ctx.db.insert("chatThreads", {
      subject, tenantId: profile.tenantId, customerId: people.customerId, ownerId: people.ownerId, lastMessageAt: now,
    });
    if (attachment) await attachOwnedUpload(ctx, attachment.id, profile._id, attachment.type === "photo" ? "chat_photo" : "chat_voice");
    const id = await ctx.db.insert("chatMessages", { threadId, senderId: profile._id, clientId, text: clean, replyTo, attachment });
    const message = (await ctx.db.get("chatMessages", id))!;
    // Sending counts as reading: the sender's own message is never unread for them.
    const readKey = people.role === "customer" ? "customerReadAt" : "ownerReadAt";
    await ctx.db.patch("chatThreads", threadId, {
      lastMessageAt: now, lastMessageId: id, lastSenderId: profile._id, lastPreview: messageLabel(message),
      [readKey]: message._creationTime,
    });
    return id;
  },
});

export const typing = mutation({
  args: { subject: subjectArg },
  handler: async (ctx, { subject }) => {
    const value = await conversation(ctx, subject);
    if (!value?.thread) return null;
    const { thread, profile, people } = value;
    if (people.closesAt !== null && Date.now() >= people.closesAt) return null;
    const record = await ctx.db.query("chatTyping").withIndex("by_threadId_and_profileId",
      (q) => q.eq("threadId", thread._id).eq("profileId", profile._id)).unique();
    const expiresAt = Date.now() + CHAT_TYPING_MS;
    if (record) await ctx.db.patch("chatTyping", record._id, { expiresAt });
    else await ctx.db.insert("chatTyping", { threadId: thread._id, profileId: profile._id, expiresAt });
    return null;
  },
});

export const markRead = mutation({
  args: { subject: subjectArg, messageId: v.id("chatMessages") },
  handler: async (ctx, { subject, messageId }) => {
    const value = await conversation(ctx, subject);
    if (!value?.thread) return null;
    const message = await ctx.db.get("chatMessages", messageId);
    if (!message || message.threadId !== value.thread._id) return null;
    const key = value.people.role === "customer" ? "customerReadAt" : "ownerReadAt";
    if (message._creationTime > (value.thread[key] ?? 0)) await ctx.db.patch("chatThreads", value.thread._id, { [key]: message._creationTime });
    return null;
  },
});

export const react = mutation({
  args: { subject: subjectArg, messageId: v.id("chatMessages"), reaction: chatReaction },
  handler: async (ctx, { subject, messageId, reaction }) => {
    const value = await conversation(ctx, subject);
    const message = await ctx.db.get("chatMessages", messageId);
    if (!value?.thread || !message || message.threadId !== value.thread._id || message.removed) {
      throw new ConvexError({ code: "chat_unavailable" });
    }
    requireOpen(value.people.closesAt);
    const key = value.people.role === "customer" ? "customerReaction" : "ownerReaction";
    await ctx.db.patch("chatMessages", messageId, { [key]: message[key] === reaction ? undefined : reaction });
    return null;
  },
});

/** Removing your own message stays allowed after the chat closes (privacy). */
export const remove = mutation({
  args: { subject: subjectArg, messageId: v.id("chatMessages") },
  handler: async (ctx, { subject, messageId }) => {
    const value = await conversation(ctx, subject);
    const message = await ctx.db.get("chatMessages", messageId);
    if (!value?.thread || !message || message.threadId !== value.thread._id || message.senderId !== value.profile._id) {
      throw new ConvexError({ code: "chat_unavailable" });
    }
    if (message.removed) return null;
    if (message.attachment) await deleteStoredFile(ctx, message.attachment.id);
    await ctx.db.patch("chatMessages", messageId, {
      removed: true, text: "", attachment: undefined, customerReaction: undefined, ownerReaction: undefined,
    });
    if (value.thread.lastMessageId === messageId) await ctx.db.patch("chatThreads", value.thread._id, { lastPreview: "Message removed" });
    return null;
  },
});

// ───────────────────────── retention ─────────────────────────

const PURGE_BATCH = 100;

async function deleteStoredFile(ctx: MutationCtx, id: Id<"_storage">) {
  if (await ctx.db.system.get("_storage", id)) await ctx.storage.delete(id);
}

async function deleteMessages(ctx: MutationCtx, messages: Doc<"chatMessages">[]) {
  for (const message of messages) {
    if (message.attachment) await deleteStoredFile(ctx, message.attachment.id);
    await ctx.db.delete("chatMessages", message._id);
  }
}

/** Deletes a thread when it has no messages left, with its typing rows. Returns whether it did. */
async function deleteThreadIfEmpty(ctx: MutationCtx, threadId: Id<"chatThreads">) {
  const left = await ctx.db.query("chatMessages").withIndex("by_threadId", (q) => q.eq("threadId", threadId)).first();
  if (left) return false;
  for (const row of await ctx.db.query("chatTyping").withIndex("by_threadId_and_profileId", (q) => q.eq("threadId", threadId)).take(10)) {
    await ctx.db.delete("chatTyping", row._id);
  }
  await ctx.db.delete("chatThreads", threadId);
  return true;
}

/** Daily: messages (and their photos and voice notes) older than 90 days, stale threads and expired typing rows. */
export const purgeExpired = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const cutoff = now - CHAT_RETENTION_MS;
    const old = await ctx.db.query("chatMessages").withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff)).take(PURGE_BATCH);
    await deleteMessages(ctx, old);
    const threads = await ctx.db.query("chatThreads").withIndex("by_lastMessageAt", (q) => q.lt("lastMessageAt", cutoff)).take(PURGE_BATCH);
    for (const thread of threads) await deleteThreadIfEmpty(ctx, thread._id);
    const typing = await ctx.db.query("chatTyping").withIndex("by_expiresAt", (q) => q.lt("expiresAt", now)).take(PURGE_BATCH);
    for (const row of typing) await ctx.db.delete("chatTyping", row._id);
    if (old.length === PURGE_BATCH || threads.length === PURGE_BATCH || typing.length === PURGE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.chat.purgeExpired, {});
    }
    return null;
  },
});

/** Account deletion: removes every chat the person took part in, in batches. */
export const purgeForProfile = internalMutation({
  args: { profileId: v.id("profiles") },
  returns: v.null(),
  handler: async (ctx, { profileId }) => {
    const thread = await ctx.db.query("chatThreads").withIndex("by_customerId_and_lastMessageAt", (q) => q.eq("customerId", profileId)).first()
      ?? await ctx.db.query("chatThreads").withIndex("by_ownerId_and_lastMessageAt", (q) => q.eq("ownerId", profileId)).first();
    if (!thread) return null;
    const batch = await ctx.db.query("chatMessages").withIndex("by_threadId", (q) => q.eq("threadId", thread._id)).take(PURGE_BATCH);
    await deleteMessages(ctx, batch);
    if (batch.length < PURGE_BATCH) await deleteThreadIfEmpty(ctx, thread._id);
    await ctx.scheduler.runAfter(0, internal.chat.purgeForProfile, { profileId });
    return null;
  },
});
