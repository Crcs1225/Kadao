import "server-only";

import { api } from "@kadao/backend/api";
import { fetchQuery } from "convex/nextjs";
import { cacheLife } from "next/cache";

import { TENANT } from "@/lib/tenant";

/** Blog data for the server-rendered pages (so search engines read the posts), cached for a few minutes. */

async function cachedList(tag: string | null) {
  "use cache";
  cacheLife("minutes");
  return await fetchQuery(api.blog.list, { tenantSlug: TENANT, ...(tag ? { tag } : {}) });
}

async function cachedPost(slug: string) {
  "use cache";
  cacheLife("minutes");
  return await fetchQuery(api.blog.get, { tenantSlug: TENANT, slug });
}

async function cachedSitemap() {
  "use cache";
  cacheLife("hours");
  return await fetchQuery(api.blog.sitemap, { tenantSlug: TENANT });
}

/** Null when the backend cannot be reached: the page says so instead of failing. */
async function safely<T>(load: () => Promise<T>, what: string): Promise<T | null> {
  if (!process.env.NEXT_PUBLIC_CONVEX_URL) return null;
  try {
    return await load();
  } catch (error) {
    console.error(`${what} unavailable`, error);
    return null;
  }
}

export type BlogList = Awaited<ReturnType<typeof cachedList>>;
export type BlogCard = BlogList["posts"][number];
export type BlogPost = NonNullable<Awaited<ReturnType<typeof cachedPost>>>;

export const blogList = (tag: string | null) => safely(() => cachedList(tag), "blog list");
/** "missing": no such published post; "down": the backend could not answer. */
export async function blogPost(slug: string): Promise<BlogPost | "missing" | "down"> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return "missing";
  const result = await safely(async () => ({ post: await cachedPost(slug) }), "blog post");
  if (!result) return "down";
  return result.post ?? "missing";
}
export const blogSitemap = () => safely(cachedSitemap, "blog sitemap");
