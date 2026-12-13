import type { MetadataRoute } from "next";
import { listingPath, sitemapListings } from "@/lib/listing-seo";
import { publicSiteUrl } from "@/lib/site-url";

const PAGES = ["/", "/discover", "/resorts", "/restaurants", "/guides", "/partners", "/about", "/terms", "/privacy", "/refunds", "/cookies"];

/** The stable public pages plus every listed resort, restaurant and guide (refreshed hourly). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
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
