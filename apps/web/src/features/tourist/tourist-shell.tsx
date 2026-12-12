"use client";

import { api } from "@kadao/backend/api";
import { useConvexAuth, useQuery } from "convex/react";
import { BedDouble, Bell, Car, Compass, Handshake, Heart, KeyRound, LayoutDashboard, LifeBuoy, ListChecks, LogOut, Map as MapIcon, Radio, UtensilsCrossed, Wallet } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { usePathname } from "next/navigation";

import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { SidebarGroup } from "@/components/ui/sidebar-group";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Logo } from "@/features/site/site-nav";
import { homeForRole } from "@/lib/consoles";
import { CartButton } from "@/features/restaurants/cart-button";
import { PageLoading } from "@/components/ui/loading";
import { OnboardingGate } from "@/features/tourist/onboarding-gate";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/book", label: "Book a ride", icon: Car },
  { href: "/dashboard/tours", label: "Tours", icon: MapIcon },
  { href: "/dashboard/restaurants", label: "Restaurants", icon: UtensilsCrossed },
  { href: "/dashboard/stays", label: "Stays", icon: BedDouble },
  { href: "/dashboard/live", label: "Live map", icon: Radio },
  { href: "/dashboard/bookings", label: "My bookings", icon: ListChecks },
  { href: "/discover", label: "Explore Bolinao", icon: Compass },
  { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
  { href: "/dashboard/favorites", label: "Favorites", icon: Heart },
  { href: "/dashboard/updates", label: "Updates", icon: Bell },
  { href: "/dashboard/partner", label: "Work with Kadao", icon: Handshake },
  { href: "/dashboard/account", label: "Account", icon: KeyRound },
] as const;

/**
 * Tourist area layout (web). Desktop: a sidebar like the Superdesign draft. Phones and tablets: a top bar
 * whose menu button opens the same links in a drawer. Only tourist accounts use it; staff are pointed to their console.
 */
export function TouristShell({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const account = useQuery(api.me.profile, isAuthenticated ? {} : "skip");
  const profile = isLoading ? undefined : isAuthenticated ? account : null;
  const pathname = usePathname();
  // Tours covers both tabs: tricycle packages and local guides.
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === "/dashboard/tours" && pathname.startsWith("/dashboard/guides")));

  const nav = (
    <>
      <SidebarGroup label="Your trip">
        {NAV.map((n) => (
          <li key={n.href}>
            <Link
              href={n.href}
              onClick={(event) => {
                if (n.href.includes("#") && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                  event.currentTarget.closest("dialog")?.close();
                }
              }}
              aria-current={active(n.href, "exact" in n) ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-2xl px-4 text-sm font-semibold transition-colors ${active(n.href, "exact" in n) ? "bg-white text-primary shadow-[0_4px_12px_rgba(58,134,255,0.1)]" : "text-muted hover:bg-white hover:text-primary"}`}
            >
              <n.icon size={18} aria-hidden /> {n.label}
            </Link>
          </li>
        ))}
      </SidebarGroup>
    </>
  );

  const footer = (
    <div className="space-y-1">
      <Link href="/dashboard#help" className="flex min-h-11 items-center gap-3 rounded-2xl px-4 text-sm font-semibold text-muted hover:bg-white hover:text-primary"
        onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.currentTarget.closest("dialog")?.close(); }}>
        <LifeBuoy size={18} aria-hidden="true" /> Trip help
      </Link>
      <SignOutButton
        className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-4 text-sm font-semibold text-danger hover:bg-danger-soft"
      >
        <LogOut size={18} aria-hidden /> Log out
      </SignOutButton>
    </div>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-cream lg:flex-row">
      <div className="lg:hidden print:hidden">
        <MobileDrawer brand={<Logo />} label="Your Kadao" hideAt="lg" footer={footer} barEnd={<CartButton />}>
          {nav}
        </MobileDrawer>
      </div>

      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-white bg-white/55 p-5 backdrop-blur-xl lg:flex xl:w-72 xl:p-7 print:hidden">
        <div className="mb-8 flex items-center justify-between gap-2 px-2">
          <Logo />
          <CartButton />
        </div>
        <nav aria-label="Your Kadao" className="min-h-0 flex-1 overflow-y-auto">
          {nav}
        </nav>
        {footer}
      </aside>

      <main className="min-w-0 flex-1 bg-cream p-4 sm:p-8 print:bg-white print:p-0">
        {profile === undefined ? (
          <PageLoading label="Loading your account…" />
        ) : !profile || profile.suspended || profile.activeRole !== "tourist" ? (
          <div className="mx-auto max-w-xl rounded-[2rem] border border-line bg-white p-8 text-center shadow-soft">
            <h1 className="text-2xl font-extrabold text-ink">This area is for tourists</h1>
            <p className="mt-2 text-muted">An active tourist account is required.</p>
            <Link href={profile && !profile.suspended ? homeForRole(profile.activeRole) : "/console"} className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-semibold text-white">
              Go to your area
            </Link>
          </div>
        ) : profile.onboardingPending ? (
          <OnboardingGate birthdaySaved={profile.onboardingBirthdaySaved} />
        ) : (
          <div className="mx-auto w-full max-w-[88rem]">{children}</div>
        )}
      </main>
    </div>
  );
}
