import { AuthBoundary } from "@/features/auth/web-auth-provider";
import { SiteChrome } from "@/features/site/site-chrome";

/** Public site pages that use the session (favorites, cart checkout, the account menu): Discover, Resorts, Restaurants, Guides, About, legal pages. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <AuthBoundary><SiteChrome>{children}</SiteChrome></AuthBoundary>;
}
