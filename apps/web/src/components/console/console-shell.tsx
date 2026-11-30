"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { KeyRound, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { allowedConsoles } from "@/lib/consoles";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { AppIcon } from "@/components/ui/app-icon";

/**
 * Console layout. Desktop: a fixed left sidebar. Phone and small tablet: a top bar whose menu
 * button opens the same links in a slide-in drawer.
 */
export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const profile = useQuery(api.me.profile, isAdminRoute ? "skip" : {});
  const items = profile && !profile.suspended ? allowedConsoles(profile.activeRole) : [];
  const hasUpdates = items.some((c) => c.sections?.some((s) => s.href.endsWith("/updates")));
  const unread = useQuery(api.notifications.unreadCount, hasUpdates ? {} : "skip");
  const link = (active: boolean) =>
    `flex min-h-11 items-center gap-2 rounded-input px-3 text-sm font-semibold md:min-h-9 ${active ? "bg-primary-soft text-primary" : "text-muted hover:bg-cream"}`;

  if (isAdminRoute) return <>{children}</>;

  const inConsole = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const consoles = items.map((c) => (
    <div key={c.href} className="flex flex-col gap-1">
      <Link href={c.href} aria-current={!c.sections && inConsole(c.href) ? "page" : undefined} className={link(!c.sections && inConsole(c.href))}>
        {c.title}
      </Link>
      {c.sections && inConsole(c.href) ? (
        <ul aria-label={c.title} className="ml-3 flex flex-col gap-1 border-l border-line pl-2">
          {c.sections.map((s, i) => {
            // The overview is the console's own address; other pages also match their sub-pages.
            const active = i === 0 ? pathname === s.href : inConsole(s.href);
            return (
              <li key={s.href}>
                <Link href={s.href} aria-current={active ? "page" : undefined} className={link(active)}>
                  {s.title}
                  {s.href.endsWith("/updates") && unread ? <span className="ml-auto rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">{unread > 99 ? "99+" : unread}<span className="sr-only"> unread</span></span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  ));
  const account = (
    <>
      {profile ? (
        <div className="px-3 py-2 text-xs text-muted">
          Signed in as <span className="font-bold text-ink">{profile.name}</span>
        </div>
      ) : null}
      <Link href="/account" aria-current={pathname === "/account" ? "page" : undefined} className={link(pathname === "/account")}>
        <KeyRound size={16} /> Change password
      </Link>
      <SignOutButton className="flex min-h-11 w-full items-center gap-2 rounded-input px-3 text-sm font-semibold text-danger hover:bg-danger-soft md:min-h-9">
        <LogOut size={16} /> Sign out
      </SignOutButton>
    </>
  );
  const brand = (
    <Link href="/console" className="flex items-center gap-2 py-2 font-extrabold text-ink">
      <AppIcon size={32} />
      Kadao
    </Link>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col md:flex-row">
      <MobileDrawer brand={brand} label="Consoles" hideAt="md" footer={account}>
        <div className="flex flex-col gap-1">{consoles}</div>
      </MobileDrawer>

      <nav aria-label="Consoles" className="hidden w-60 shrink-0 flex-col gap-1 border-r border-line bg-white p-3 md:flex">
        <Link href="/console" className="px-3 py-2 font-extrabold text-ink">
          Kadao
        </Link>
        {consoles}
        <div className="mt-auto">{account}</div>
      </nav>
      <main className="min-w-0 flex-1 bg-cream p-4 sm:p-6">{children}</main>
    </div>
  );
}
