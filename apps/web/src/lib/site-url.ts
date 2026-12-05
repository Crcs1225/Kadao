/** The public origin must be configured for canonical links and sitemap URLs. */
export function publicSiteUrl(): URL | undefined {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://kadao.app" : undefined);
  if (!configured) return undefined;
  try {
    const url = new URL(configured);
    return (url.protocol === "https:" || (process.env.NODE_ENV === "development" && url.protocol === "http:")) ? new URL(url.origin) : undefined;
  } catch { return undefined; }
}
