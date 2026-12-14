import { BLOG_LIMITS, blogReadMinutes, blogSlug, cleanBlogTag, isBlogSlug, safeBlogHref } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { tenantBySlug } from "./lib/tenant";
import { attachOwnedUpload } from "./media";

/**
 * Public blog (decided 2026-12-14): admins write posts about Bolinao (trivia, history, places, food, stays, tips)
 * to bring visitors to the website. Drafts are only seen by admins; published posts are public, newest first,
 * with up to three featured ones on top and filters by tag.
 */

/** Published posts a public list reads (rows without their text, so this stays small). */
const PUBLIC_LIMIT = 200;
const FEATURED = 3;
const RELATED = 3;

const clean = (s: string, max: number) => s.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ").slice(0, max);

async function coverUrl(ctx: QueryCtx, post: Doc<"blogPosts">) {
  return post.coverId ? await ctx.storage.getUrl(post.coverId) : null;
}

/** What a list shows of a post (never the text). */
async function card(ctx: QueryCtx, post: Doc<"blogPosts">) {
  return {
    slug: post.slug, title: post.title, excerpt: post.excerpt, tags: post.tags, featured: post.featured,
    publishedAt: post.publishedAt ?? post.updatedAt, readMinutes: post.readMinutes,
    coverUrl: await coverUrl(ctx, post), coverAlt: post.coverAlt ?? "",
  };
}

async function published(ctx: QueryCtx, tenantId: Id<"tenants">) {
  return await ctx.db.query("blogPosts").withIndex("by_tenantId_and_status_and_publishedAt", (q) => q.eq("tenantId", tenantId).eq("status", "published"))
    .order("desc").take(PUBLIC_LIMIT);
}

// ───────────────────────── public ─────────────────────────

/** The blog page: featured posts, then the newest (optionally one tag), and every tag with its count. */
export const list = query({
  args: { tenantSlug: v.string(), tag: v.optional(v.string()) },
  handler: async (ctx, { tenantSlug, tag }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    const posts = await published(ctx, tenant._id);
    const counts = new Map<string, number>();
    for (const p of posts) for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    const chosen = tag ? posts.filter((p) => p.tags.includes(tag)) : posts;
    const featured = tag ? [] : posts.filter((p) => p.featured).slice(0, FEATURED);
    return {
      featured: await Promise.all(featured.map((p) => card(ctx, p))),
      posts: await Promise.all(chosen.filter((p) => !featured.includes(p)).map((p) => card(ctx, p))),
      tags: [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    };
  },
});

/** One published post with its text, sources and up to three related posts (sharing a tag). */
export const get = query({
  args: { tenantSlug: v.string(), slug: v.string() },
  handler: async (ctx, { tenantSlug, slug }) => {
    if (!isBlogSlug(slug)) return null;
    const tenant = await tenantBySlug(ctx, tenantSlug);
    const post = await ctx.db.query("blogPosts").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id).eq("slug", slug)).unique();
    if (!post || post.status !== "published") return null;
    const body = await ctx.db.query("blogBodies").withIndex("by_postId", (q) => q.eq("postId", post._id)).unique();
    const others = (await published(ctx, tenant._id)).filter((p) => p._id !== post._id);
    const related = [...others.filter((p) => p.tags.some((t) => post.tags.includes(t))), ...others.filter((p) => !p.tags.some((t) => post.tags.includes(t)))].slice(0, RELATED);
    return { ...(await card(ctx, post)), body: body?.body ?? "", sources: post.sources, updatedAt: post.updatedAt, related: await Promise.all(related.map((p) => card(ctx, p))) };
  },
});

/** Published posts for the sitemap. */
export const sitemap = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    return (await published(ctx, tenant._id)).map((p) => ({ slug: p.slug, updatedAt: p.updatedAt }));
  },
});

// ───────────────────────── admins ─────────────────────────

export const adminList = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "content:edit");
    const posts = await ctx.db.query("blogPosts").withIndex("by_tenantId_and_updatedAt", (q) => q.eq("tenantId", me.tenantId)).order("desc").take(300);
    return await Promise.all(posts.map(async (p) => ({ _id: p._id, status: p.status, updatedAt: p.updatedAt, ...(await card(ctx, p)) })));
  },
});

export const adminGet = query({
  args: { postId: v.id("blogPosts") },
  handler: async (ctx, { postId }) => {
    const me = await requirePermission(ctx, "content:edit");
    const post = await ctx.db.get("blogPosts", postId);
    if (!post || post.tenantId !== me.tenantId) return null;
    const body = await ctx.db.query("blogBodies").withIndex("by_postId", (q) => q.eq("postId", post._id)).unique();
    return { ...post, body: body?.body ?? "", coverUrl: await coverUrl(ctx, post) };
  },
});

const postFields = {
  title: v.string(),
  slug: v.string(),
  excerpt: v.string(),
  body: v.string(),
  tags: v.array(v.string()),
  featured: v.boolean(),
  coverAlt: v.optional(v.string()),
  sources: v.array(v.object({ label: v.string(), url: v.string() })),
};
type PostInput = { title: string; slug: string; excerpt: string; body: string; tags: string[]; featured: boolean; coverAlt?: string; sources: { label: string; url: string }[] };

/** Checks a post's fields; throws `invalid_details` naming the fields to fix. */
function checked(input: PostInput) {
  const problems: string[] = [];
  const title = clean(input.title, 1000);
  const slug = input.slug.trim() ? input.slug.trim().toLowerCase() : blogSlug(title);
  const excerpt = clean(input.excerpt, 1000);
  const body = input.body.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" ? c : " ")).trim();
  const tags = [...new Set(input.tags.map(cleanBlogTag))];
  const sources = input.sources.map((s) => ({ label: clean(s.label, 120), url: safeBlogHref(s.url) }));
  if (title.length < 3 || title.length > BLOG_LIMITS.title) problems.push("title");
  if (!isBlogSlug(slug)) problems.push("slug");
  if (excerpt.length > BLOG_LIMITS.excerpt) problems.push("excerpt");
  if (body.length < 1 || body.length > BLOG_LIMITS.body) problems.push("body");
  if (tags.some((t) => t === null) || tags.length > BLOG_LIMITS.tags) problems.push("tags");
  if (sources.length > BLOG_LIMITS.sources || sources.some((s) => !s.label || !s.url)) problems.push("sources");
  if ((input.coverAlt ?? "").length > BLOG_LIMITS.coverAlt) problems.push("coverAlt");
  if (problems.length) throw new ConvexError({ code: "invalid_details", fields: problems });
  return {
    title, slug, body, featured: input.featured, readMinutes: blogReadMinutes(body),
    excerpt: excerpt || autoExcerpt(body),
    tags: tags as string[], sources: sources as { label: string; url: string }[],
    ...(input.coverAlt?.trim() ? { coverAlt: clean(input.coverAlt, BLOG_LIMITS.coverAlt) } : {}),
  };
}

/** No excerpt given: the first paragraph (not a heading or list), as plain text, cut near 200 characters. */
function autoExcerpt(body: string) {
  const first = body.split(/\n\s*\n/).find((b) => !/^\s*(#|[-*]\s|\d+[.)]\s)/.test(b)) ?? "";
  const plain = clean(first.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"), 1000);
  return plain.length <= 200 ? plain : `${plain.slice(0, plain.lastIndexOf(" ", 199))}…`;
}

async function slugFree(ctx: QueryCtx, tenantId: Id<"tenants">, slug: string, self: Id<"blogPosts"> | null) {
  const same = await ctx.db.query("blogPosts").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId).eq("slug", slug)).unique();
  return !same || same._id === self;
}

async function writeBody(ctx: MutationCtx, postId: Id<"blogPosts">, body: string) {
  const row = await ctx.db.query("blogBodies").withIndex("by_postId", (q) => q.eq("postId", postId)).unique();
  if (row) await ctx.db.patch("blogBodies", row._id, { body });
  else await ctx.db.insert("blogBodies", { postId, body });
}

/** Create or edit a post (it stays a draft until published). A new cover replaces the old file. */
export const save = mutation({
  args: { postId: v.optional(v.id("blogPosts")), ...postFields, coverId: v.optional(v.id("_storage")), removeCover: v.optional(v.boolean()) },
  returns: v.id("blogPosts"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "content:edit");
    const post = args.postId ? await ctx.db.get("blogPosts", args.postId) : null;
    if (args.postId && (!post || post.tenantId !== me.tenantId)) throw new ConvexError({ code: "not_found" });
    const fields = checked(args);
    if (!(await slugFree(ctx, me.tenantId, fields.slug, post?._id ?? null))) throw new ConvexError({ code: "blog_slug_taken" });
    let coverId = post?.coverId;
    if (args.coverId && args.coverId !== post?.coverId) {
      await attachOwnedUpload(ctx, args.coverId, me._id, "blog_cover");
      if (post?.coverId) await ctx.storage.delete(post.coverId);
      coverId = args.coverId;
    } else if (args.removeCover && post?.coverId) {
      await ctx.storage.delete(post.coverId);
      coverId = undefined;
    }
    const { body, ...meta } = fields;
    const now = Date.now();
    let id: Id<"blogPosts">;
    if (post) {
      await ctx.db.replace("blogPosts", post._id, {
        tenantId: post.tenantId, status: post.status, authorId: post.authorId, ...(post.publishedAt ? { publishedAt: post.publishedAt } : {}),
        ...meta, ...(coverId ? { coverId } : {}), updatedAt: now,
      });
      id = post._id;
    } else {
      id = await ctx.db.insert("blogPosts", { tenantId: me.tenantId, status: "draft", authorId: me._id, ...meta, ...(coverId ? { coverId } : {}), updatedAt: now });
    }
    await writeBody(ctx, id, body);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: post ? "blog.edited" : "blog.created", entity: "blogPosts", entityId: id, detail: fields.slug });
    return id;
  },
});

/** Publish (first time sets the date) or take back to draft. */
export const setStatus = mutation({
  args: { postId: v.id("blogPosts"), status: v.union(v.literal("draft"), v.literal("published")) },
  returns: v.null(),
  handler: async (ctx, { postId, status }) => {
    const me = await requirePermission(ctx, "content:edit");
    const post = await ctx.db.get("blogPosts", postId);
    if (!post || post.tenantId !== me.tenantId) throw new ConvexError({ code: "not_found" });
    if (post.status === status) return null;
    await ctx.db.patch("blogPosts", postId, { status, ...(status === "published" && !post.publishedAt ? { publishedAt: Date.now() } : {}) });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: `blog.${status}`, entity: "blogPosts", entityId: postId, detail: post.slug });
    return null;
  },
});

/** Delete a post, its text and its cover photo. */
export const remove = mutation({
  args: { postId: v.id("blogPosts") },
  returns: v.null(),
  handler: async (ctx, { postId }) => {
    const me = await requirePermission(ctx, "content:edit");
    const post = await ctx.db.get("blogPosts", postId);
    if (!post || post.tenantId !== me.tenantId) throw new ConvexError({ code: "not_found" });
    const body = await ctx.db.query("blogBodies").withIndex("by_postId", (q) => q.eq("postId", postId)).unique();
    if (body) await ctx.db.delete("blogBodies", body._id);
    if (post.coverId) await ctx.storage.delete(post.coverId);
    await ctx.db.delete("blogPosts", postId);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "blog.deleted", entity: "blogPosts", entityId: postId, detail: post.slug });
    return null;
  },
});

/**
 * Staff only, from the command line: add posts as drafts (for example the first posts Kadao wrote). A slug already
 * in the town is skipped, so a second run adds nothing.
 *   npx convex run blog:importDrafts '{"tenantSlug":"bolinao","posts":[...]}'
 */
export const importDrafts = internalMutation({
  args: { tenantSlug: v.string(), posts: v.array(v.object(postFields)) },
  handler: async (ctx, { tenantSlug, posts }) => {
    if (posts.length > 20) throw new Error("At most 20 posts per run");
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", tenantSlug)).unique();
    if (!tenant) throw new Error(`No town with slug ${tenantSlug}`);
    const created: string[] = [];
    const skipped: string[] = [];
    for (const input of posts) {
      const { body, ...meta } = checked(input);
      if (!(await slugFree(ctx, tenant._id, meta.slug, null))) {
        skipped.push(meta.slug);
        continue;
      }
      const id = await ctx.db.insert("blogPosts", { tenantId: tenant._id, status: "draft", authorId: null, ...meta, updatedAt: Date.now() });
      await writeBody(ctx, id, body);
      await audit(ctx, { tenantId: tenant._id, actorId: null, action: "blog.imported", entity: "blogPosts", entityId: id, detail: meta.slug });
      created.push(meta.slug);
    }
    return { created, skipped };
  },
});
