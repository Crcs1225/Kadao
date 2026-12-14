/**
 * The public blog (decided 2026-12-14): admins write posts about Bolinao (trivia, history, places, food, stays,
 * tips). Pure rules shared by the backend (checks) and the website (rendering).
 */

/** Tags the blog starts with; admins may add their own. */
export const BLOG_TAGS = ["Trivia", "History", "Places", "Food", "Stays", "Tips"] as const;

export const BLOG_LIMITS = {
  title: 120, excerpt: 300, body: 20_000, tags: 5, tag: 24, sources: 10, coverAlt: 200,
  /** Photos inside one post's text (the cover is separate). */
  images: 12,
} as const;

/** A post's address: lower-case words joined by dashes, from the title when none is given. */
export function blogSlug(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export const isBlogSlug = (slug: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 80;

/** A tag as stored: trimmed, single spaces, first letter upper-case; null when it is not a plain word or two. */
export function cleanBlogTag(raw: string): string | null {
  const tag = raw.trim().replace(/\s+/g, " ");
  if (!/^[\p{L}][\p{L}\p{N} '&-]*$/u.test(tag) || tag.length > BLOG_LIMITS.tag) return null;
  return tag.charAt(0).toUpperCase() + tag.slice(1);
}

/** A link a post may carry: a page on this site ("/resorts/…") or an https address. Anything else is dropped. */
export function safeBlogHref(href: string): string | null {
  const h = href.trim();
  if (/^\/(?![/\\])[^\s\\]*$/.test(h)) return h; // a site path; "//x" and "/\x" would leave the site
  try {
    const url = new URL(h);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

export type BlogInline = { text: string; bold?: boolean; href?: string };
export type BlogBlock =
  | { type: "h2" | "h3" | "p"; content: BlogInline[] }
  | { type: "ul" | "ol"; items: BlogInline[][] }
  /** A photo uploaded for the post (`![caption](image:<id>)` on its own line); `id` is the stored file's id. */
  | { type: "img"; id: string; alt: string };

/** A photo line: `![caption](image:<id>)`. Only uploaded photos, never outside image links. */
const IMAGE_LINE = /^!\[([^\]]*)\]\(image:([\w;-]{1,80})\)$/;

/** The photo line to insert for an uploaded photo. */
export const blogImageLine = (id: string, caption = "") => `![${caption.replace(/[[\]\s]+/g, " ").trim()}](image:${id})`;

/** The ids of the photos a post's text uses, in order, without repeats. */
export function blogImageIds(body: string): string[] {
  const ids: string[] = [];
  for (const raw of body.replace(/\r\n?/g, "\n").split("\n")) {
    const m = IMAGE_LINE.exec(raw.trim());
    if (m && !ids.includes(m[2]!)) ids.push(m[2]!);
  }
  return ids;
}

/** `**bold**` and `[text](link)`; everything else is plain text (never HTML). */
export function parseBlogInline(text: string): BlogInline[] {
  const out: BlogInline[] = [];
  const pattern = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ text: m[1], bold: true });
    else {
      const href = safeBlogHref(m[3]!);
      out.push(href ? { text: m[2]!, href } : { text: m[2]! });
    }
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.filter((part) => part.text.length > 0);
}

/**
 * A post body in a small Markdown subset: `## ` and `### ` headings, `- ` and `1. ` lists, blank lines between
 * paragraphs, photo lines (`![caption](image:<id>)`), plus bold and links inside a line.
 */
export function parseBlogBody(body: string): BlogBlock[] {
  const blocks: BlogBlock[] = [];
  let para: string[] = [];
  let list: { type: "ul" | "ol"; items: BlogInline[][] } | null = null;
  const flush = () => {
    if (para.length) blocks.push({ type: "p", content: parseBlogInline(para.join(" ")) });
    para = [];
    if (list) blocks.push(list);
    list = null;
  };
  for (const raw of body.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const heading = /^(#{2,3})\s+(.+)$/.exec(line);
    const bullet = /^[-*]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    const image = IMAGE_LINE.exec(line);
    if (!line) flush();
    else if (image) {
      flush();
      blocks.push({ type: "img", id: image[2]!, alt: image[1]!.trim() });
    }
    else if (heading) {
      flush();
      blocks.push({ type: heading[1] === "##" ? "h2" : "h3", content: parseBlogInline(heading[2]!) });
    } else if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      if (para.length || (list && list.type !== type)) flush();
      list ??= { type, items: [] };
      list.items.push(parseBlogInline((bullet ?? numbered)![1]!));
    } else {
      if (list) flush();
      para.push(line);
    }
  }
  flush();
  return blocks;
}

/** About how long a post takes to read (200 words a minute), at least one minute. */
export const blogReadMinutes = (body: string) => Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));

/** No summary given: the first paragraph (not a heading or list), as plain text, cut near 200 characters. */
export function blogExcerpt(body: string): string {
  const first = parseBlogBody(body).find((b) => b.type === "p");
  const plain = first && "content" in first ? first.content.map((part) => part.text).join("").replace(/\s+/g, " ").trim() : "";
  if (plain.length <= 200) return plain;
  const cut = plain.lastIndexOf(" ", 199);
  return `${plain.slice(0, cut > 0 ? cut : 199)}…`;
}
