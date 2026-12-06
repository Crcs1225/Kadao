"use client";

import { api } from "@kadao/backend/api";
import { useConvexAuth, useQuery } from "convex/react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

import { NavDrawer } from "@/components/ui/mobile-drawer";
import { btn } from "@/components/ui/button-styles";
import { TouristAccountMenu } from "@/features/tourist/tourist-account-menu";
import { CartButton } from "@/features/restaurants/cart-button";
import { cn } from "@/lib/cn";

import { Logo, SITE_NAV } from "./site-nav";

function subscribeToScroll(update: () => void) {
  window.addEventListener("scroll", update, { passive: true });
  return () => window.removeEventListener("scroll", update);
}

function isScrolled() {
  return window.scrollY > 24;
}

function initialScroll() {
  return false;
}

/** Public site header: page links, staff sign-in and the app call-to-action. Phones get a slide-in drawer. */
export function SiteHeader() {
  const pathname = usePathname();
  const scrolled = useSyncExternalStore(subscribeToScroll, isScrolled, initialScroll);
  const home = pathname === "/";
  const { isAuthenticated, isLoading } = useConvexAuth();
  const signedInProfile = useQuery(api.me.profile, isAuthenticated ? {} : "skip");
  const profile = isLoading ? undefined : isAuthenticated ? signedInProfile : null;
  const tourist = profile?.activeRole === "tourist" && !profile.suspended ? profile : null;
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className={`sticky top-0 z-50 ${home ? "-mb-16 px-2 sm:-mb-20 sm:px-4" : "border-b border-line bg-white"}`}>
      <nav className={`mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 border px-4 motion-safe:transition-[background-color,border-color,box-shadow] sm:h-20 sm:px-6 ${home && scrolled ? "rounded-2xl border-white/90 bg-white/95 shadow-lg shadow-sky-950/10 backdrop-blur-lg" : "border-transparent"}`} aria-label="Main">
        <Logo />
        <div className="hidden items-center gap-6 lg:flex xl:gap-10">
          {SITE_NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={`font-medium transition-colors hover:text-primary ${active(n.href) ? "text-primary" : "text-muted"}`}
            >
              {n.label}
            </Link>
          ))}
        </div>
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          {tourist ? <TouristAccountMenu name={tourist.name} showDashboard /> : profile !== undefined && (
            <>
              <Link href="/sign-in" className={cn(btn.outline, "hidden items-center whitespace-nowrap bg-white/80 transition-colors hover:bg-white md:inline-flex md:min-h-11")}>
                Sign in
              </Link>
              <Link href="/#app" className={cn(btn.primary, "hidden items-center whitespace-nowrap px-5 transition-colors sm:inline-flex md:min-h-11")}>
                Get the app
              </Link>
            </>
          )}
          <CartButton hideWhenEmpty browseHref="/restaurants" />
          <NavDrawer
            brand={<Logo />}
            label="Main"
            hideAt="lg"
            footer={profile !== undefined && !tourist ? (
              <div className="flex flex-col gap-3">
                <Link href="/sign-in" className={cn(btn.outline, "flex min-h-12 items-center justify-center hover:bg-cream")}>
                  Sign in
                </Link>
                <Link href="/#app" className={cn(btn.primary, "flex min-h-12 items-center justify-center")}>
                  Get the app
                </Link>
              </div>
            ) : undefined}
          >
            <ul className="space-y-1">
              {SITE_NAV.map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active(n.href) ? "page" : undefined}
                    className={`flex min-h-12 items-center rounded-xl px-3 font-semibold ${active(n.href) ? "bg-primary-soft text-primary" : "text-ink hover:bg-cream"}`}
                  >
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </NavDrawer>
        </div>
      </nav>
    </header>
  );
}
