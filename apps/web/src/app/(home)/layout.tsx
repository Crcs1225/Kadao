import { AnonymousConvexProvider } from "@/features/auth/anonymous-convex-provider";
import { SiteChrome } from "@/features/site/site-chrome";

/**
 * The landing page: no session is read on the server and Clerk's scripts are not loaded, so it is
 * served from cache. The header shows the signed-out links; the proxy sends a signed-in person who
 * taps "Sign in" to their home.
 */
export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return <AnonymousConvexProvider><SiteChrome>{children}</SiteChrome></AnonymousConvexProvider>;
}
