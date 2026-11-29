"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Car, Compass, KeyRound, LayoutDashboard, ListChecks, LogOut, Map as MapIcon, Menu, UserCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { SignOutButton } from "@/features/auth/sign-out-button";
import { Logo } from "@/features/site/site-nav";
import { homeForRole } from "@/lib/consoles";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/book", label: "Book a ride", icon: Car },
  { href: "/dashboard/tours", label: "Tours", icon: MapIcon },
  { href: "/dashboard/bookings", label: "My bookings", icon: ListChecks },
  { href: "/dashboard/guides", label: "Guide tours", icon: UserCheck },
  { href: "/discover", label: "Explore Bolinao", icon: Compass },
  { href: "/dashboard/account", label: "Account", icon: KeyRound },
] as const;

/**
 * Tourist area layout (web). Desktop: a sidebar like the Superdesign draft. Phones: a top bar with
 * a menu. Only tourist accounts use it; staff are pointed to their console.
 */
export function TouristShell({ children }: { children: React.ReactNode }) {
  const profile = useQuery(api.me.profile, {});
  const pathname = usePathname();
  const [menu, setMenu] = useState<{ open: boolean; at: string }>({ open: false, at: pathname });
  const open = menu.open && menu.at === pathname;
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  const nav = (
    <>
      <ul className="space-y-1">
        {NAV.map((n) => (
          <li key={n.href}>
            <Link
              href={n.href}
              aria-current={active(n.href, "exact" in n) ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-2xl px-4 text-sm font-semibold transition-colors ${active(n.href, "exact" in n) ? "bg-white text-primary shadow-[0_4px_12px_rgba(58,134,255,0.1)]" : "text-muted hover:bg-white hover:text-primary"}`}
            >
              <n.icon size={18} aria-hidden /> {n.label}
            </Link>
          </li>
        ))}
      </ul>
      <SignOutButton
        className="mt-4 flex min-h-11 w-full items-center gap-3 rounded-2xl px-4 text-sm font-semibold text-danger hover:bg-danger-soft"
      >
        <LogOut size={18} aria-hidden /> Log out
      </SignOutButton>
    </>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col lg:flex-row">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-white px-4 py-2 lg:hidden">
        <Logo />
        <button
          type="button"
          aria-expanded={open}
          aria-controls="tourist-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setMenu({ open: !open, at: pathname })}
          className="flex size-11 items-center justify-center rounded-xl text-ink hover:bg-cream"
        >
          {open ? <X size={24} /> : <Menu size={24} />}
        </button>
      </header>
      {open ? (
        <nav id="tourist-nav" aria-label="Your Kadao" className="sticky top-[61px] z-20 border-b border-line bg-white p-4 lg:hidden">
          {nav}
        </nav>
      ) : null}

      <aside className="hidden w-72 shrink-0 flex-col border-r border-line bg-white p-6 lg:flex">
        <div className="mb-10 px-2">
          <Logo />
        </div>
        <nav aria-label="Your Kadao" className="flex flex-1 flex-col">
          {nav}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 bg-cream p-4 sm:p-8">
        {profile === undefined ? (
          <p role="status" className="text-muted">Loading your account…</p>
        ) : !profile || profile.suspended || profile.activeRole !== "tourist" ? (
          <div className="mx-auto max-w-xl rounded-[2rem] border border-line bg-white p-8 text-center shadow-soft">
            <h1 className="text-2xl font-extrabold text-ink">This area is for tourists</h1>
            <p className="mt-2 text-muted">An active tourist account is required.</p>
            <Link href={profile && !profile.suspended ? homeForRole(profile.activeRole) : "/console"} className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-semibold text-white">
              Go to your area
            </Link>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
