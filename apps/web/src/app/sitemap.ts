import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { listingPath, sitemapListings } from "@/lib/listing-seo";
import { publicSiteUrl } from "@/lib/site-url";

const PAGES = ["/", "/discover", "/resorts", "/restaurants", "/guides", "/partners", "/rentals", "/entertainment", "/contact", "/about", "/terms", "/privacy", "/refunds", "/cookies"];

/** The stable public pages plus every listed resort, restaurant and guide (refreshed hourly). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built on request (listings change; a build-time failure must not freeze an empty list). The data is cached hourly.
  await connection();
  const site = publicSiteUrl();
  if (!site) return [];
  const listings = await sitemapListings();
  const paths = [
    ...PAGES,
    ...(listings?.resorts ?? []).map((id) => listingPath("resort", id)),
    ...(listings?.restaurants ?? []).map((id) => listingPath("restaurant", id)),
    ...(listings?.guides ?? []).map((id) => listingPath("guide", id)),
  ];
  return paths.map((path) => ({ url: new URL(path, site).toString() }));
}
