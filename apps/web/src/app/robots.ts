import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  const site = publicSiteUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/accountant", "/console", "/dashboard", "/dispatcher", "/driver", "/guide/", "/lgu", "/resort/", "/restaurant/", "/rider/", "/reset-password", "/validate-email", "/accept-invite", "/report-bug"] },
    ...(site ? { sitemap: new URL("/sitemap.xml", site).toString() } : {}),
  };
}
