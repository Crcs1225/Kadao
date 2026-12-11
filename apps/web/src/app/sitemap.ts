import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/lib/site-url";

/** Only stable public pages belong here. Individual listings need a public server-side index. */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = publicSiteUrl();
  if (!site) return [];
  return ["/", "/discover", "/resorts", "/restaurants", "/guides", "/partners", "/about", "/terms", "/privacy", "/refunds", "/cookies"].map((path) => ({ url: new URL(path, site).toString() }));
}
