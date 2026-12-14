import { describe, expect, it } from "vitest";

import { blogImageLine } from "@kadao/core";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Public blog (decided 2026-12-14). */

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).buffer;

const post = (title: string, extra: Partial<{ slug: string; tags: string[]; featured: boolean; body: string; sources: { label: string; url: string }[] }> = {}) => ({
  title, slug: extra.slug ?? "", excerpt: "", body: extra.body ?? `## ${title}\n\nSome words about Bolinao.`, tags: extra.tags ?? ["History"],
  featured: extra.featured ?? false, sources: extra.sources ?? [],
});

describe("blog", () => {
  it("admins write drafts; only published posts are public, featured first, filterable by tag", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const a = await admin.mutation(api.blog.save, post("Cape Bolinao Lighthouse", { featured: true }));
    const b = await admin.mutation(api.blog.save, post("Binungey", { tags: ["Food"] }));
    await admin.mutation(api.blog.save, post("Still a draft"));

    expect((await t.query(api.blog.list, { tenantSlug: "bolinao" })).posts).toEqual([]);
    await admin.mutation(api.blog.setStatus, { postId: a, status: "published" });
    await admin.mutation(api.blog.setStatus, { postId: b, status: "published" });

    const page = await t.query(api.blog.list, { tenantSlug: "bolinao" });
    expect(page.featured.map((p) => p.slug)).toEqual(["cape-bolinao-lighthouse"]);
    expect(page.posts.map((p) => p.slug)).toEqual(["binungey"]);
    expect(page.tags).toEqual([{ name: "Food", count: 1 }, { name: "History", count: 1 }]);
    expect(page.posts[0]).not.toHaveProperty("body");
    expect(page.posts[0]?.excerpt).toBe("Some words about Bolinao.");
    const food = await t.query(api.blog.list, { tenantSlug: "bolinao", tag: "Food" });
    expect([food.featured.length, food.posts.map((p) => p.slug)]).toEqual([0, ["binungey"]]);

    const one = await t.query(api.blog.get, { tenantSlug: "bolinao", slug: "cape-bolinao-lighthouse" });
    expect(one?.body).toContain("Some words");
    expect(one?.related.map((p) => p.slug)).toEqual(["binungey"]);
    expect(await t.query(api.blog.get, { tenantSlug: "bolinao", slug: "still-a-draft" })).toBeNull();
  });

  it("refuses tourists, bad fields and a taken slug", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.blog.save, post("Hello there"))).rejects.toThrow();
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.blog.save, post("Hi", { tags: ["<b>"] }))).rejects.toThrow(/invalid_details/);
    await expect(admin.mutation(api.blog.save, post("Sources", { sources: [{ label: "x", url: "javascript:alert(1)" }] }))).rejects.toThrow(/invalid_details/);
    await admin.mutation(api.blog.save, post("Same title"));
    await expect(admin.mutation(api.blog.save, post("Other", { slug: "same-title" }))).rejects.toThrow(/blog_slug_taken/);
  });

  it("imports drafts once and deletes a post with its text", async () => {
    const t = await seededBackend();
    const first = await t.mutation(internal.blog.importDrafts, { tenantSlug: "bolinao", posts: [post("Bolinao trivia", { tags: ["Trivia"] })] });
    expect(first).toEqual({ created: ["bolinao-trivia"], skipped: [] });
    const again = await t.mutation(internal.blog.importDrafts, { tenantSlug: "bolinao", posts: [post("Bolinao trivia")] });
    expect(again.skipped).toEqual(["bolinao-trivia"]);
    const admin = await signInAs(t, "admin");
    const [row] = await admin.query(api.blog.adminList, {});
    expect(row?.status).toBe("draft");
    await admin.mutation(api.blog.remove, { postId: row!._id });
    expect(await t.run(async (ctx) => [(await ctx.db.query("blogPosts").collect()).length, (await ctx.db.query("blogBodies").collect()).length])).toEqual([0, 0]);
  });

  it("keeps photos in the text: own fresh uploads only, deleted when taken out or with the post", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const superAdmin = await signInAs(t, "superadmin");
    const first = await admin.action(api.media.upload, { purpose: "blog_image", mime: "image/png", bytes: PNG });
    const second = await admin.action(api.media.upload, { purpose: "blog_image", mime: "image/png", bytes: PNG });
    const body = (...ids: string[]) => `## Photos\n\nIntro.\n\n${ids.map((id) => blogImageLine(id, "The lighthouse")).join("\n\n")}`;
    const postId = await admin.mutation(api.blog.save, post("Photo post", { body: body(first, second) }));
    await admin.mutation(api.blog.setStatus, { postId, status: "published" });
    const page = await t.query(api.blog.get, { tenantSlug: "bolinao", slug: "photo-post" });
    expect(page!.images.map((i) => i.id)).toEqual([first, second]);
    expect(page!.images.every((i) => i.url.startsWith("http"))).toBe(true);
    // Another admin's upload, a cover upload and a made-up id are refused.
    const others = await superAdmin.action(api.media.upload, { purpose: "blog_image", mime: "image/png", bytes: PNG });
    const cover = await admin.action(api.media.upload, { purpose: "blog_cover", mime: "image/png", bytes: PNG });
    await expect(admin.mutation(api.blog.save, { ...post("Photo post", { body: body(first, others) }), postId })).rejects.toThrow(/upload_not_owned/);
    await expect(admin.mutation(api.blog.save, { ...post("Photo post", { body: body(first, cover) }), postId })).rejects.toThrow(/upload_not_owned/);
    await expect(admin.mutation(api.blog.save, { ...post("Photo post", { body: body(first, "abcdefghij1234") }), postId })).rejects.toThrow(/invalid_details/);
    // Taking a photo out deletes its file; deleting the post deletes the rest.
    await admin.mutation(api.blog.save, { ...post("Photo post", { body: body(first) }), postId });
    expect(await t.run(async (ctx) => [await ctx.storage.getUrl(first), await ctx.storage.getUrl(second)].map((u) => u !== null))).toEqual([true, false]);
    await admin.mutation(api.blog.remove, { postId });
    expect(await t.run(async (ctx) => (await ctx.storage.getUrl(first)) !== null)).toBe(false);
    // Tourists cannot upload post photos.
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.action(api.media.upload, { purpose: "blog_image", mime: "image/png", bytes: PNG })).rejects.toThrow(/forbidden|permission/);
  });
});
