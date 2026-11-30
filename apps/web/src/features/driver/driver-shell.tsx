"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { KeyRound, LayoutDashboard, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { Logo } from "@/features/site/site-nav";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { PageLoading } from "@/components/ui/loading";

/** Driver area on the web: a top bar (works on a phone browser too). Only driver accounts use it. */
export function DriverShell({ children }: { children: React.ReactNode }) {
  const profile = useQuery(api.me.profile, {});
  const isDriver = profile?.activeRole === "driver";
  const account = useQuery(api.dispatch.driverAccount, isDriver ? {} : "skip");
  const checkOut = useMutation(api.dispatch.checkOut);
  const pathname = usePathname();
  const link = (href: string) =>
    `inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold ${pathname === href ? "bg-primary-soft text-primary" : "text-muted hover:bg-primary-soft hover:text-primary"}`;

  const items = (
    <>
      <Link href="/driver" aria-current={pathname === "/driver" ? "page" : undefined} className={link("/driver")}>
        <LayoutDashboard size={16} aria-hidden /> Dashboard
      </Link>
      <Link href="/driver/account" aria-current={pathname === "/driver/account" ? "page" : undefined} className={link("/driver/account")}>
        <KeyRound size={16} aria-hidden /> Account
      </Link>
      {profile !== undefined && (!isDriver || account !== undefined) ? <SignOutButton goesOffDuty={account?.status === "approved"} beforeSignOut={async () => {
        if (account?.status === "approved") await checkOut({ releaseOffer: true });
      }} className="inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-danger hover:bg-danger-soft">
        <LogOut size={16} aria-hidden /> Sign out
      </SignOutButton> : null}
    </>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <MobileDrawer brand={<><Logo /><span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">Driver</span></>} label="Driver" hideAt="sm">
        <div className="flex flex-col gap-1 [&>*]:w-full">
          {items}
        </div>
      </MobileDrawer>
      <header className="sticky top-0 z-30 hidden border-b border-line bg-white sm:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-8 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">Driver</span>
          </div>
          <nav aria-label="Driver" className="flex flex-wrap items-center gap-1">
            {items}
          </nav>
        </div>
      </header>
      <main className="min-w-0 flex-1 bg-cream p-4 sm:p-8">
        {profile === undefined ? <PageLoading label="Loading your account…" /> : !isDriver ? (
          <div className="mx-auto max-w-xl rounded-[2rem] border border-line bg-white p-8 text-center shadow-soft">
            <h1 className="text-2xl font-extrabold text-ink">This area is for drivers</h1>
            <p className="mt-2 text-muted">You are signed in with another kind of account.</p>
            <Link href={profile?.activeRole === "tourist" ? "/dashboard" : "/console"} className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-semibold text-white">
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
