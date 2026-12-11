"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Bell, CalendarDays, ClipboardList, KeyRound, LayoutDashboard, LogOut, Wallet } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { usePathname } from "next/navigation";

import { SignOutButton } from "@/features/auth/sign-out-button";
import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { Logo } from "@/features/site/site-nav";
import { homeForRole } from "@/lib/consoles";
import { PageLoading } from "@/components/ui/loading";
import { GuideRegistration } from "@/features/auth/role-registration";
import { DeskAlerts } from "@/features/updates/desk-alerts";

/** Guide area on the web (P2-01/P2-02). Only guide accounts use it. */
export function GuideShell({ children }: { children: React.ReactNode }) {
  const profile = useQuery(api.me.profile, {});
  const isGuide = profile?.activeRole === "guide" && !profile.suspended;
  const record = useQuery(api.guides.myStatus, isGuide ? {} : "skip");
  const unread = useQuery(api.notifications.unreadCount, isGuide ? {} : "skip");
  const pathname = usePathname();
  const link = (href: string) =>
    `inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold ${pathname === href ? "bg-primary-soft text-primary" : "text-muted hover:bg-primary-soft hover:text-primary"}`;

  const items = (
    <>
      <Link href="/guide" aria-current={pathname === "/guide" ? "page" : undefined} className={link("/guide")}>
        <LayoutDashboard size={16} aria-hidden /> Dashboard
      </Link>
      <Link href="/guide#requests" className="inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-muted hover:bg-primary-soft hover:text-primary">
        <ClipboardList size={16} aria-hidden /> Bookings
      </Link>
      <Link href="/guide#calendar" className="inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-muted hover:bg-primary-soft hover:text-primary">
        <CalendarDays size={16} aria-hidden /> Calendar
      </Link>
      <Link href="/guide/payouts" aria-current={pathname === "/guide/payouts" ? "page" : undefined} className={link("/guide/payouts")}>
        <Wallet size={16} aria-hidden /> Payouts
      </Link>
      <Link href="/guide/updates" aria-current={pathname === "/guide/updates" ? "page" : undefined} className={link("/guide/updates")}>
        <Bell size={16} aria-hidden /> Updates {unread ? <span className="ml-auto rounded-full bg-danger px-2 text-xs font-bold text-white">{unread > 99 ? "99+" : unread}<span className="sr-only"> unread</span></span> : null}
      </Link>
      <Link href="/guide/account" aria-current={pathname === "/guide/account" ? "page" : undefined} className={link("/guide/account")}>
        <KeyRound size={16} aria-hidden /> Account
      </Link>
      <SignOutButton className="inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-danger hover:bg-danger-soft">
        <LogOut size={16} aria-hidden /> Sign out
      </SignOutButton>
    </>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col lg:flex-row">
      <DeskAlerts />
      <MobileDrawer brand={<><Logo /><span className="rounded-full bg-accent/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">Guide</span></>} label="Guide" hideAt="lg">
        <div className="flex flex-col gap-1 [&>*]:w-full">
          {items}
        </div>
      </MobileDrawer>
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-white p-4 lg:flex">
        <div className="mb-8 px-2"><Logo /><p className="mt-2 text-xs font-semibold text-muted">Guide workspace</p></div>
        <nav aria-label="Guide" className="flex flex-col gap-1">{items}</nav>
      </aside>
      <main className="min-w-0 flex-1 bg-cream p-4 sm:p-8">
        {profile === undefined ? (
          <PageLoading label="Loading your account…" />
        ) : !profile || profile.suspended || profile.activeRole !== "guide" ? (
          <div className="mx-auto max-w-xl rounded-[2rem] border border-line bg-white p-8 text-center shadow-soft">
            <h1 className="text-2xl font-extrabold text-ink">This area is for guides</h1>
            <p className="mt-2 text-muted">An active guide account is required.</p>
            <Link href={profile && !profile.suspended ? homeForRole(profile.activeRole) : "/console"} className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-semibold text-white">
              Go to your area
            </Link>
          </div>
        ) : record === undefined ? <PageLoading label="Loading your account…" /> : record === null ? <GuideRegistration /> : (
          children
        )}
      </main>
    </div>
  );
}
