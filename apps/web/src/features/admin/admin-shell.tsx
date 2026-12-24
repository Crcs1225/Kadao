"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ChevronDown, LogOut } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { AppIcon } from "@/components/ui/app-icon";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";

import { ADMIN_NAV, isCurrent, type AdminLink } from "./admin-nav";
import { AdminSearch } from "./admin-search";
import { useAdminWaiting, waitingByPage, waitingText } from "./admin-waiting";

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const profile = useQuery(api.me.profile, {});
  const name = profile?.name;
  const initials = name?.split(/\s+/).slice(0, 2).map((word) => word[0]).join("");
  const isSuperAdmin = profile?.activeRole === "super_admin";
  const isAdmin = isSuperAdmin || profile?.activeRole === "admin";
  const waiting = useAdminWaiting(isAdmin);
  const pages = waiting ? waitingByPage(waiting.counts) : null;
  const unread = useQuery(api.notifications.unreadCount, isAdmin ? {} : "skip");

  const brand = (
    <Link href="/admin" className="flex min-w-0 items-center gap-2">
      <AppIcon size={32} />
      <span className="text-xl font-bold tracking-tighter text-primary">Kadao</span>
      <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">Admin</span>
    </Link>
  );

  const sections = ADMIN_NAV.map(({ title, links }) => ({ title, links: (links as readonly AdminLink[]).filter((link) => !link.superAdminOnly || isSuperAdmin) }));
  const badges = new Map<string, Badge>();
  if (unread) badges.set("/admin/updates", { text: unread > 99 ? "99+" : String(unread), count: unread, urgent: true, word: "unread" });
  if (waiting && pages) for (const [href, { count, urgent }] of pages) badges.set(href, { text: waitingText(count, waiting.limit), count, urgent, word: "waiting" });

  // The drawer copy of the links skips Ctrl+K, so one key press opens one search.
  const links = (inDrawer: boolean) => (
    <div className="flex flex-col gap-3">
      <AdminSearch sections={sections} shortcut={!inDrawer} />
      {sections.map((section) => <NavGroup key={section.title} {...section} pathname={pathname} badges={badges} />)}
    </div>
  );

  const account = (
    <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
      <Avatar className="size-10 shrink-0"><AvatarFallback className="bg-accent/40 text-sm font-bold text-ink">{initials || "…"}</AvatarFallback></Avatar>
      <Link href="/account" className="min-w-0">
        <span className="block truncate text-sm font-bold">{name ?? "Admin account"}</span>
        <span className="block text-xs text-muted">{isSuperAdmin ? "Super admin" : "Administrator"}</span>
      </Link>
      <SignOutButton className="ml-auto grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger" label="Sign out"><LogOut size={18} /></SignOutButton>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-white text-ink">
      <div className="print:hidden">
        <MobileDrawer brand={brand} label="Admin sections" hideAt="lg" footer={account}>
          {links(true)}
        </MobileDrawer>
      </div>
      <aside className="fixed inset-y-0 z-50 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex print:hidden">
        <div className="mb-4 p-6">{brand}</div>
        <nav aria-label="Admin sections" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {links(false)}
        </nav>
        <div className="border-t border-slate-100 p-4">{account}</div>
      </aside>
      <main className="flex min-h-[calc(100dvh-3.5rem)] min-w-0 flex-col lg:ml-64 lg:min-h-screen print:ml-0">{children}</main>
    </div>
  );
}

type Badge = { text: string; count: number; urgent: boolean; word: string };

const BadgePill = ({ badge }: { badge: Badge }) => (
  <span className={cn("ml-auto rounded-full px-2 text-xs font-bold", badge.urgent ? "bg-danger text-white" : "bg-accent text-on-accent")}>{badge.text}<span className="sr-only"> {badge.word}</span></span>
);

/**
 * One folding group of the side menu. "Today" is always open; the others open when they hold the page you are on, or
 * when you tap them. A closed group still shows how much waits inside, so nothing urgent hides.
 */
function NavGroup({ title, links, pathname, badges }: { title: string; links: readonly AdminLink[]; pathname: string; badges: Map<string, Badge> }) {
  const always = title === "Today";
  const here = links.some((link) => isCurrent(link.href, pathname));
  // What the person chose, until they move to another page; then the group follows the page again.
  const [chosen, setChosen] = useState<{ open: boolean; at: string } | null>(null);
  const [kept, setKept] = useState(false);
  const open = always || (chosen?.at === pathname ? chosen.open : here || kept);
  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => { if (here) current.current?.scrollIntoView?.({ block: "nearest" }); }, [here, pathname]);

  const waiting = links.flatMap((link) => badges.get(link.href) ?? []);
  const total = waiting.reduce((sum, badge) => sum + badge.count, 0);
  const id = `admin-nav-${title.toLowerCase()}`;
  const list = (
    <ul id={id} hidden={!open} className="space-y-1">
      {links.map(({ label, href, icon: Icon }) => {
        const active = isCurrent(href, pathname);
        const badge = badges.get(href);
        return (
          <li key={href}>
            <Link ref={active ? current : undefined} href={href} aria-current={pathname === href ? "page" : undefined}
              className={cn("flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition lg:min-h-10", active ? "bg-primary text-white" : "text-muted hover:bg-primary-soft hover:text-primary")}>
              <Icon className="shrink-0" size={18} aria-hidden="true" />
              {label}
              {badge ? <BadgePill badge={badge} /> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
  if (always) return list;
  return (
    <div>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => { setChosen({ open: !open, at: pathname }); setKept(!open); }}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-bold text-ink transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary lg:min-h-10">
          {title}
          {!open && total ? <BadgePill badge={{ text: total > 99 ? "99+" : String(total), count: total, urgent: waiting.some((badge) => badge.urgent), word: "waiting" }} /> : null}
          <ChevronDown size={16} aria-hidden="true" className={cn("shrink-0 text-muted transition-transform", open && "rotate-180", (open || !total) && "ml-auto")} />
        </button>
      </h2>
      {list}
    </div>
  );
}
