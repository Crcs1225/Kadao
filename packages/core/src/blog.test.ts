import { describe, expect, it } from "vitest";

import { blogExcerpt, blogReadMinutes, blogSlug, cleanBlogTag, isBlogSlug, parseBlogBody, safeBlogHref } from "./blog";

describe("blog rules", () => {
  it("makes slugs from titles", () => {
    expect(blogSlug("Cape Bolinao Lighthouse: A Short History!")).toBe("cape-bolinao-lighthouse-a-short-history");
    expect(blogSlug("Kain & Lakad sa Bolinao")).toBe("kain-and-lakad-sa-bolinao");
    expect(isBlogSlug("ok-slug-1")).toBe(true);
    expect(isBlogSlug("Bad Slug")).toBe(false);
  });

  it("cleans tags", () => {
    expect(cleanBlogTag("  local   food ")).toBe("Local food");
    expect(cleanBlogTag("<script>")).toBeNull();
    expect(cleanBlogTag("x".repeat(30))).toBeNull();
  });

  it("keeps only site and https links", () => {
    expect(safeBlogHref("/resorts/abc")).toBe("/resorts/abc");
    expect(safeBlogHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeBlogHref("javascript:alert(1)")).toBeNull();
    expect(safeBlogHref("//evil.com")).toBeNull();
    expect(safeBlogHref("/\\evil.com")).toBeNull();
    expect(safeBlogHref("http://plain.com")).toBeNull();
  });

  it("parses headings, paragraphs, lists, bold and links, never HTML", () => {
    const blocks = parseBlogBody("## Title\n\nOne **bold** line\ncontinues [here](/resorts).\n\n- a\n- b [x](javascript:void)\n\n1. first\n2. second\n\n<b>raw</b>");
    expect(blocks).toEqual([
      { type: "h2", content: [{ text: "Title" }] },
      { type: "p", content: [{ text: "One " }, { text: "bold", bold: true }, { text: " line continues " }, { text: "here", href: "/resorts" }, { text: "." }] },
      { type: "ul", items: [[{ text: "a" }], [{ text: "b " }, { text: "x" }]] },
      { type: "ol", items: [[{ text: "first" }], [{ text: "second" }]] },
      { type: "p", content: [{ text: "<b>raw</b>" }] },
    ]);
  });

  it("makes a plain summary from the first paragraph", () => {
    expect(blogExcerpt("## Title\n\n- a list\n\nSee **the** [tower](/x) today.")).toBe("See the tower today.");
    const long = blogExcerpt(`## T\n\n${"word ".repeat(80)}`);
    expect(long.length).toBeLessThanOrEqual(201);
    expect(long.endsWith("…")).toBe(true);
  });

  it("estimates reading time", () => {
    expect(blogReadMinutes("word ".repeat(450))).toBe(2);
    expect(blogReadMinutes("")).toBe(1);
  });
});
