"use client";

import { useConsoleReadiness } from "@/features/auth/console-readiness";
import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { Bell, ChevronDown, KeyRound, LayoutDashboard, LogOut } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { AppIcon } from "@/components/ui/app-icon";
import { manilaToday } from "@/lib/format";
import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { Logo } from "@/features/site/site-nav";
import { SignOutButton, SignOutConfirm } from "@/features/auth/sign-out-button";
import { PageLoading } from "@/components/ui/loading";
import { DriverRegistration } from "@/features/auth/role-registration";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Driver area on the web: a top bar (works on a phone browser too). Only driver accounts use it. */
export function DriverShell({ children }: { children: React.ReactNode }) {
  const profile = useQuery(api.me.profile, {});
  const isDriver = profile?.activeRole === "driver";
  const account = useQuery(api.dispatch.driverAccount, isDriver ? {} : "skip");
  const checkOut = useMutation(api.dispatch.checkOut);
  const readiness = useConsoleReadiness();
  const canUseQueue = account?.status === "approved" && readiness?.settingsReady;
  const home = useQuery(api.dispatch.driverHome, canUseQueue ? { onDate: manilaToday() } : "skip");
  const unread = useQuery(api.notifications.unreadCount, isDriver ? {} : "skip");
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const menuLinks = [
    { href: "/driver", label: "Dashboard", icon: LayoutDashboard },
    { href: "/driver/updates", label: "Updates", icon: Bell },
    { href: "/driver/account", label: "Account", icon: KeyRound },
  ];
  const link = (href: string) =>
    `inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-sm font-semibold ${pathname === href ? "bg-primary-soft text-primary" : "text-muted hover:bg-primary-soft hover:text-primary"}`;

  const items = (
    <>
      <Link href="/driver" aria-current={pathname === "/driver" ? "page" : undefined} className={link("/driver")}>
        <LayoutDashboard size={16} aria-hidden /> Dashboard
      </Link>
      <Link href="/driver/updates" aria-current={pathname === "/driver/updates" ? "page" : undefined} className={link("/driver/updates")}>
        <Bell size={16} aria-hidden /> Updates
      </Link>
      <Link href="/driver/account" aria-current={pathname === "/driver/account" ? "page" : undefined} className={link("/driver/account")}>
        <KeyRound size={16} aria-hidden /> Account
      </Link>
      {profile !== undefined && (!isDriver || account !== undefined) ? <SignOutButton goesOffDuty={Boolean(canUseQueue)} beforeSignOut={async () => {
        if (canUseQueue) await checkOut({ releaseOffer: true });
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
        <div className="mx-auto flex min-h-16 max-w-[1440px] items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-5">
            <Link href="/driver" className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-primary">
              <AppIcon size={30} /> Kadao Driver
            </Link>
            {home && <div className="border-l border-line pl-5">
              <Link href={home.trip ? "/driver#active-trip" : "/driver#queue"} className="flex items-center gap-2 rounded-full border border-line bg-slate-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                <span aria-hidden className={`size-2 rounded-full ${home.checkedIn || home.trip ? "bg-green-500" : "bg-slate-300"}`} />
                {home.trip ? "On a trip" : home.checkedIn ? "Online" : "Offline"}
              </Link>
            </div>}
          </div>
          <nav aria-label="Driver" className="flex items-center gap-4">
            <Link href="/driver/updates" aria-label={unread ? `Updates, ${unread} unread` : "Updates"} className="relative grid size-10 place-items-center rounded-full text-muted hover:bg-primary-soft hover:text-primary">
              <Bell size={20} aria-hidden />
              {Boolean(unread) && <span aria-hidden className="absolute right-2 top-2 size-2 rounded-full border border-white bg-danger" />}
            </Link>
            {account && <DropdownMenu>
              <DropdownMenuTrigger className="flex min-h-11 items-center gap-3 border-l border-line pl-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
                <div className="text-right"><p className="text-sm font-bold text-ink">{account.name}</p><p className="text-[10px] font-bold uppercase tracking-wider text-muted">{account.plate}</p></div>
                <Avatar aria-hidden className="size-9"><AvatarFallback className="bg-primary-soft font-extrabold text-primary">{account.name.trim()[0]}</AvatarFallback></Avatar>
                <ChevronDown size={14} className="text-muted" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="w-48 rounded-2xl p-2 shadow-lg">
                {menuLinks.map(({ href, label, icon: Icon }) => (
                  <DropdownMenuItem key={href} asChild className={`min-h-11 rounded-2xl px-4 font-semibold ${pathname === href ? "bg-primary-soft text-primary" : "text-muted"} focus:bg-primary-soft focus:text-primary`}>
                    <Link href={href} aria-current={pathname === href ? "page" : undefined}><Icon size={16} aria-hidden /> {label}</Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem variant="destructive" className="min-h-11 rounded-2xl px-4 font-semibold" onSelect={() => setSigningOut(true)}><LogOut size={16} aria-hidden /> Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>}
            <SignOutConfirm open={signingOut} onOpenChange={setSigningOut} goesOffDuty={Boolean(canUseQueue)} beforeSignOut={async () => {
              if (canUseQueue) await checkOut({ releaseOffer: true });
            }} />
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
        ) : account === undefined ? <PageLoading label="Loading your account…" /> : account === null ? <DriverRegistration /> : (
          children
        )}
      </main>
    </div>
  );
}
