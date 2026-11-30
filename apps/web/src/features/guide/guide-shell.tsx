"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { KeyRound, LayoutDashboard, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { SignOutButton } from "@/features/auth/sign-out-button";
import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { Logo } from "@/features/site/site-nav";
import { homeForRole } from "@/lib/consoles";
import { PageLoading } from "@/components/ui/loading";

/** Guide area on the web (P2-01/P2-02). Only guide accounts use it. */
export function GuideShell({ children }: { children: React.ReactNode }) {
  const profile = useQuery(api.me.profile, {});
  const pathname = usePathname();
  const link = (href: string) =>
    `inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold ${pathname === href ? "bg-primary-soft text-primary" : "text-muted hover:bg-primary-soft hover:text-primary"}`;

  const items = (
    <>
      <Link href="/guide" aria-current={pathname === "/guide" ? "page" : undefined} className={link("/guide")}>
        <LayoutDashboard size={16} aria-hidden /> Dashboard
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
    <div className="flex min-w-0 flex-1 flex-col">
      <MobileDrawer brand={<><Logo /><span className="rounded-full bg-accent/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">Guide</span></>} label="Guide" hideAt="sm">
        <div className="flex flex-col gap-1 [&>*]:w-full">
          {items}
        </div>
      </MobileDrawer>
      <header className="sticky top-0 z-30 hidden border-b border-line bg-white sm:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-8 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-full bg-accent/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">Guide</span>
          </div>
          <nav aria-label="Guide" className="flex flex-wrap items-center gap-1">
            {items}
          </nav>
        </div>
      </header>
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
        ) : (
          children
        )}
      </main>
    </div>
  );
}
