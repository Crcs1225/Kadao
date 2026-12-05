import { clerkMiddleware } from "@clerk/nextjs/server";
import { api } from "@kadao/backend/api";
import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";

import { canOpenConsole, touristReturnPath, homeForRole, roleForPath, SUPER_ADMIN_PATHS } from "@/lib/consoles";
import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convex-auth";

const EMAIL_LINK_PAGES = new Set(["/validate-email", "/reset-password"]);
/** Legacy landing URL and fallback for accounts without an active profile. */
const CONSOLE_HOME = "/console";
/** Public site pages (plus each guide's profile, /guides/<id>). "/resorts" and "/restaurants" are public lists (plus /restaurants/<id>); the owner consoles are "/resort" and "/restaurant". */
const PUBLIC_PAGES = new Set(["/", "/discover", "/resorts", "/restaurants", "/guides", "/about", "/terms", "/privacy", "/refunds", "/cookies", "/robots.txt", "/sitemap.xml"]);

async function authorize(request: import("next/server").NextRequest, { getToken, isAuthenticated }: { getToken: () => Promise<string | null | undefined>; isAuthenticated: () => Promise<boolean> }) {
  const pathname = request.nextUrl.pathname;
  // Landing pages of emailed links: opened from a tourist's inbox, before any sign-in.
  if (EMAIL_LINK_PAGES.has(pathname)) return;
  // The public site (landing, Discover, Resorts, Guides, About).
  if (PUBLIC_PAGES.has(pathname) || /^\/(?:guides|resorts|restaurants|rider)\/[^/]+$/.test(pathname)) return;
  const authenticated = await isAuthenticated();
  const isSignIn = pathname === "/sign-in";
  if (isSignIn && !authenticated) return;
  if (!authenticated) {
    // Keep where the tourist was going (for example their restaurant cart) through sign-in.
    const returnTo = touristReturnPath(pathname);
    return nextjsProxyRedirect(request, returnTo ? `/sign-in?returnTo=${encodeURIComponent(returnTo)}` : "/sign-in");
  }

  const section = roleForPath(pathname);
  const isConsoleHome = pathname === CONSOLE_HOME;
  if (!section && !isSignIn && !isConsoleHome) return;

  const token = await getToken();
  if (!token) throw new Error("Missing Convex session token");
  const profile = await fetchQuery(api.me.profile, {}, { token });
  if (isSignIn || isConsoleHome) {
    if (profile && !profile.suspended) {
      const guidePath = profile.activeRole === "tourist" ? touristReturnPath(request.nextUrl.searchParams.get("returnTo")) : null;
      return nextjsProxyRedirect(request, guidePath ?? homeForRole(profile.activeRole));
    }
    if (isSignIn) return nextjsProxyRedirect(request, CONSOLE_HOME);
    return;
  }
  const superAdminOnly = SUPER_ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (section && (!profile || profile.suspended || !canOpenConsole(profile.activeRole, section) || (superAdminOnly && profile.activeRole !== "super_admin"))) {
    return new NextResponse("You do not have access to this console.", {
      status: 403,
      headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

const legacyProxy = convexAuthNextjsProxy((request, session) =>
  authorize(request, {
    ...session,
    isAuthenticated: async () => Boolean(await session.getToken()) && await session.isAuthenticated(),
  }),
);
const clerkProxy = clerkMiddleware(async (auth, request) => {
  if (/^\/(?:sign-in|sign-up)\/clerk(?:\/|$)/.test(request.nextUrl.pathname)) return;
  const session = await auth();
  if (!session.userId) return legacyProxy(request);
  try {
    return await authorize(request, {
      isAuthenticated: async () => true,
      getToken: () => session.getToken({ template: "convex" }),
    });
  } catch {
    if (request.nextUrl.pathname === CONSOLE_HOME && request.nextUrl.searchParams.has("authError")) return;
    return nextjsProxyRedirect(request, "/console?authError=1");
  }
});

export default process.env.KADAO_WEB_CLERK === "true" ? clerkProxy : legacyProxy;

// Netlify packages this web-standard middleware directly as an Edge Function.
export const config = {
  // Auth handlers set their own cookies. The image optimizer fetches public assets without a session.
  matcher: ["/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|manifest.webmanifest|kadao-icon.png|icon-192.png|icon-512.png|(?:landing|stay-demo|tour-stops|restaurant-demo)/).*)"],
};
