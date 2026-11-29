import { api } from "@kadao/backend/api";
import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";

import { canOpenConsole, CONSOLES } from "@/lib/consoles";
import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convex-auth";

const EMAIL_LINK_PAGES = new Set(["/validate-email", "/reset-password"]);

export default convexAuthNextjsProxy(async (request, { getToken, isAuthenticated }) => {
  const pathname = request.nextUrl.pathname;
  // Landing pages of emailed links: opened from a tourist's inbox, before any sign-in.
  if (EMAIL_LINK_PAGES.has(pathname)) return;
  const authenticated = await isAuthenticated();
  if (pathname === "/sign-in") {
    if (authenticated) return nextjsProxyRedirect(request, "/");
    return;
  }
  if (!authenticated) return nextjsProxyRedirect(request, "/sign-in");

  const section = CONSOLES.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
  if (!section) return;

  const token = await getToken();
  if (!token) return nextjsProxyRedirect(request, "/sign-in");
  const profile = await fetchQuery(api.me.profile, {}, { token });
  if (!profile || profile.suspended || !canOpenConsole(profile.activeRole, section.role)) {
    return new NextResponse("You do not have access to this console.", {
      status: 403,
      headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
});

export const config = {
  // Keep /auth/* out: those route handlers set their own cookies.
  matcher: ["/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico).*)"],
};
