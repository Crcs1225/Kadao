"use client";

import { api } from "@kadao/backend/api";
import { useConvexAuth, useQuery } from "convex/react";
import { Bell, BedDouble, Building2, CalendarDays, Car, ChartNoAxesColumn, ClipboardList, KeyRound, LayoutDashboard, LogOut, MessageSquare, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { MobileDrawer, NavDrawer } from "@/components/ui/mobile-drawer";
import { allowedConsoles } from "@/lib/consoles";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { SidebarGroup } from "@/components/ui/sidebar-group";
import { manilaToday } from "@/lib/format";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { AppIcon } from "@/components/ui/app-icon";
import { PageLoading } from "@/components/ui/loading";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

/**
 * Console layout. Desktop: a fixed left sidebar. Phone and small tablet: a top bar whose menu
 * button opens the same links in a slide-in drawer.
 */
export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isResortRoute = pathname === "/resort" || pathname.startsWith("/resort/");
  const shell = <ConsoleLayout pathname={pathname} isResortRoute={isResortRoute}>{children}</ConsoleLayout>;
  return isResortRoute ? <ResortSessionGate>{shell}</ResortSessionGate> : shell;
}

function ResortSessionGate({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <PageLoading fullScreen label="Checking your resort session…" />;
  if (isAuthenticated) return children;

  return (
    <main className="grid min-h-dvh flex-1 place-items-center bg-cream p-4">
      <div className="w-full max-w-md rounded-card bg-white p-6 shadow-soft sm:p-8">
        <h1 className="text-xl font-bold text-ink">Sign in to your resort dashboard</h1>
        <p className="mt-2 text-sm text-muted">Kadao couldn’t verify your session. Sign in to continue.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/sign-in?staff=1" className={cn(btn.primary, "inline-flex items-center md:min-h-11")}>Sign in</Link>
          <SignOutButton className="min-h-11 rounded-input border border-line px-4 text-sm font-semibold text-ink hover:bg-cream">Clear session</SignOutButton>
        </div>
      </div>
    </main>
  );
}

function ConsoleLayout({ children, pathname, isResortRoute }: { children: React.ReactNode; pathname: string; isResortRoute: boolean }) {
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const profile = useQuery(api.me.profile, isAdminRoute ? "skip" : {});
  const resort = useQuery(api.businessDashboard.resort, isResortRoute && profile?.activeRole === "resort" ? { today: manilaToday() } : "skip");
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

  if (isResortRoute) {
    const links = [
      { label: "Dashboard", href: "/resort", icon: LayoutDashboard },
      { label: "My Listing", href: "/resort/listing", icon: Building2 },
      { label: "Rooms & Rates", href: "/resort/rooms", icon: BedDouble },
      { label: "Bookings", href: "/resort/bookings", icon: ClipboardList },
      { label: "Calendar", href: "/resort/calendar", icon: CalendarDays },
    ];
    const resortLinks = <div className="flex min-h-full flex-col gap-5">
      <SidebarGroup label="Menu">{links.map(({label, href, icon: Icon}) => <li key={href}><Link href={href} aria-current={pathname === href ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm font-semibold ${pathname === href ? "bg-primary text-white" : "text-muted hover:bg-primary-soft hover:text-primary"}`}><Icon size={18} aria-hidden />{label}</Link></li>)}</SidebarGroup>
      <SidebarGroup label="Operations"><li><Link href="/resort/reviews" aria-current={pathname === "/resort/reviews" ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm font-semibold ${pathname === "/resort/reviews" ? "bg-primary text-white" : "text-muted hover:bg-primary-soft hover:text-primary"}`}><MessageSquare size={18} aria-hidden />Guests & Reviews</Link></li>
        <li><Link href="/resort/driver-requests" aria-current={pathname === "/resort/driver-requests" ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm font-semibold ${pathname === "/resort/driver-requests" ? "bg-primary text-white" : "text-muted hover:bg-primary-soft hover:text-primary"}`}><Car size={18} aria-hidden />Driver Requests</Link></li>
      </SidebarGroup>
      <SidebarGroup label="System">
        <li><Link href="/resort/reports" aria-current={pathname === "/resort/reports" ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm font-semibold ${pathname === "/resort/reports" ? "bg-primary text-white" : "text-muted hover:bg-primary-soft hover:text-primary"}`}><ChartNoAxesColumn size={18} aria-hidden />Reports</Link></li>
        <li><Link href="/resort/settings" className="flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm font-semibold text-muted hover:bg-primary-soft hover:text-primary"><Settings size={18} aria-hidden />Settings</Link></li>
      </SidebarGroup>
      <div className="mt-auto rounded-2xl bg-cream p-4 text-sm"><p className="font-bold text-ink">Need Help?</p><p className="mt-1 text-xs text-muted">Find Kadao information and support.</p><Link href="/about" className="mt-3 block rounded-xl bg-white px-3 py-2 text-center text-xs font-bold text-primary">Support Center</Link></div>
    </div>;
    const resortBrand = <Link href="/resort" className="flex items-center gap-2 text-xl font-bold text-primary"><AppIcon size={32} />Kadao</Link>;
    return <div className="min-h-screen bg-white">
      <aside className="fixed inset-y-0 z-50 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="mb-4 p-6">{resortBrand}</div>
        <nav aria-label="Resort sections" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{resortLinks}</nav>
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-col lg:ml-64">
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-line bg-white px-3 sm:px-6 lg:min-h-20 lg:gap-3 lg:px-8">
          <NavDrawer brand={resortBrand} label="Resort sections" hideAt="lg">{resortLinks}</NavDrawer>
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"><span className="truncate text-sm font-bold text-ink sm:text-lg">{resort?.resort.name ?? "Resort dashboard"}</span>{resort?.resort.tier && <span className={`hidden shrink-0 rounded-full px-3 py-1 text-xs font-bold sm:inline-flex ${resort.resort.tier === "verified" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{TIER_PILL[resort.resort.tier].label}</span>}</div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-4"><Link href="/resort/updates" aria-label={unread ? `Updates, ${unread} unread` : "Updates"} className="relative grid size-10 place-items-center rounded-full bg-slate-50 text-muted"><Bell size={19} />{Boolean(unread) && <span className="absolute right-1 top-1 rounded-full bg-danger px-1 text-[10px] text-white">{unread}</span>}</Link><details className="relative border-l border-line pl-1 sm:pl-4">
            <summary aria-label="Open account menu" className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-xl [&::-webkit-details-marker]:hidden">
              <span className="hidden text-right text-sm font-bold sm:block">{profile?.name}<span className="block text-xs font-normal text-muted">Owner</span></span>
              <span className="grid size-10 place-items-center rounded-full bg-primary-soft font-bold text-primary">{profile?.name?.charAt(0)}</span>
            </summary>
            <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded-2xl border border-line bg-white p-2 shadow-lg">
              <Link href="/resort/settings" className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-ink hover:bg-primary-soft"><Settings size={16} aria-hidden /> Settings</Link>
              <SignOutButton className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold text-danger hover:bg-danger-soft"><LogOut size={16} aria-hidden /> Sign out</SignOutButton>
            </div>
          </details></div>
        </header>
        <main className="min-w-0 flex-1 bg-cream p-4 sm:p-8">{children}</main>
      </div>
    </div>;
  }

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
