import { blogImageLine, parseBlogBody, safeBlogHref, type BlogInline } from "@kadao/core";
import type { JSONContent } from "@tiptap/react";

import type { BlogImage } from "@/features/blog/blog-body";

/**
 * The editor works on a document; posts are stored in the small text format of @kadao/core (headings, paragraphs,
 * bold, links, lists, photo lines). These two convert between them, so the backend, its checks and the public pages
 * stay the same whatever editor writes the post.
 */

const inlineToDoc = (parts: BlogInline[]): JSONContent[] =>
  parts.map((p) => ({
    type: "text",
    text: p.text,
    ...(p.href ? { marks: [{ type: "link", attrs: { href: p.href } }] } : p.bold ? { marks: [{ type: "bold" }] } : {}),
  }));

/** Stored text → editor document. Photos get their link from `images` (saved photos) by id. */
export function bodyToDoc(body: string, images: BlogImage[]): JSONContent {
  const urls = new Map(images.map((i) => [i.id, i.url]));
  const content: JSONContent[] = parseBlogBody(body).map((block) => {
    if (block.type === "img") return { type: "image", attrs: { src: urls.get(block.id) ?? "", alt: block.alt, blogId: block.id } };
    if (block.type === "h2" || block.type === "h3") return { type: "heading", attrs: { level: block.type === "h2" ? 2 : 3 }, content: inlineToDoc(block.content) };
    if (!("items" in block)) return { type: "paragraph", content: inlineToDoc(block.content) };
    return {
      type: block.type === "ul" ? "bulletList" : "orderedList",
      content: block.items.map((item) => ({ type: "listItem", content: [{ type: "paragraph", content: inlineToDoc(item) }] })),
    };
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/** One line of text from a node's inline content: bold and safe links kept, everything else plain. */
function inlineText(node: JSONContent): string {
  return (node.content ?? []).map((child) => {
    if (child.type === "hardBreak") return " ";
    if (child.type !== "text" || !child.text) return "";
    const text = child.text.replace(/\s+/g, " ");
    const link = child.marks?.find((m) => m.type === "link");
    const href = typeof link?.attrs?.href === "string" ? safeBlogHref(link.attrs.href) : null;
    if (href) return `[${text.replace(/[[\]]/g, "")}](${href})`;
    if (child.marks?.some((m) => m.type === "bold") && text.trim()) return `**${text.replace(/\*/g, "")}**`;
    return text;
  }).join("").replace(/\*{4}/g, "").trim();
}

/** The text of a list item: its paragraphs (and any nested list) joined on one line. */
function itemText(item: JSONContent): string {
  return (item.content ?? []).map((child) => (child.type === "paragraph" ? inlineText(child) : (child.content ?? []).map(itemText).join(" "))).join(" ").trim();
}

/** Editor document → stored text. */
export function docToBody(doc: JSONContent): string {
  const blocks: string[] = [];
  for (const node of doc.content ?? []) {
    if (node.type === "heading") {
      const text = inlineText(node);
      if (text) blocks.push(`${node.attrs?.level === 3 ? "###" : "##"} ${text}`);
    } else if (node.type === "paragraph") {
      const text = inlineText(node);
      if (text) blocks.push(text);
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      const items = (node.content ?? []).map(itemText).filter(Boolean);
      if (items.length) blocks.push(items.map((text, i) => (node.type === "bulletList" ? `- ${text}` : `${i + 1}. ${text}`)).join("\n"));
    } else if (node.type === "image" && typeof node.attrs?.blogId === "string") {
      blocks.push(blogImageLine(node.attrs.blogId, typeof node.attrs.alt === "string" ? node.attrs.alt : ""));
    }
  }
  return blocks.join("\n\n");
}
