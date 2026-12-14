import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Public blog (decided 2026-12-14). */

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
});
