"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Activity, Award, Banknote, Bell, Building2, ChartNoAxesColumn, ClipboardList, Database, Handshake, History, Inbox, Landmark, LayoutDashboard, LogOut, Image as ImageIcon, Megaphone, MessageSquare, Newspaper, Percent, QrCode, Send, Settings, ShieldAlert, Table2, TrendingUp, Undo2, UserCheck, Users, UtensilsCrossed, Wallet } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { SidebarGroup } from "@/components/ui/sidebar-group";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { AppIcon } from "@/components/ui/app-icon";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { AdminSearch } from "./admin-search";

const navigation = [
  {
    title: "Overview",
    links: [
      { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
      { label: "Updates", href: "/admin/updates", icon: Bell },
      { label: "Analytics", href: "/admin/analytics", icon: ChartNoAxesColumn },
      { label: "Weekly Report", href: "/admin/weekly-report", icon: ClipboardList },
      { label: "Sales", href: "/admin/sales", icon: Wallet },
      { label: "QR Payments", href: "/admin/payments", icon: QrCode },
      { label: "Refunds", href: "/admin/refunds", icon: Undo2 },
      { label: "Payouts", href: "/admin/payouts", icon: Landmark },
    ],
  },
  {
    title: "Operations",
    links: [
      { label: "Access Requests", href: "/admin/leads", icon: Inbox },
      { label: "Listing Leads", href: "/admin/listing-leads", icon: Megaphone },
      { label: "Blog", href: "/admin/blog", icon: Newspaper },
      { label: "Listing Inquiries", href: "/admin/listing-inquiries", icon: Send },
      { label: "Traffic We Send", href: "/admin/traffic", icon: TrendingUp },
      { label: "Applications", href: "/admin/applications", icon: Handshake },
      { label: "Kadao Trusted", href: "/admin/trusted", icon: Award },
      { label: "Driver Queue", href: "/admin/drivers", icon: UserCheck },
      { label: "Ride Rates", href: "/admin/rates", icon: Banknote },
      { label: "Guides", href: "/admin/guides", icon: Users },
      { label: "Resorts", href: "/admin/resorts", icon: Building2 },
      { label: "Restaurants", href: "/admin/restaurants", icon: UtensilsCrossed },
    ],
  },
  {
    title: "Safety",
    links: [
      { label: "Visitor Photos", href: "/admin/visitor-photos", icon: ImageIcon },
      { label: "Disputes", href: "/admin/disputes", icon: MessageSquare },
      { label: "Incidents", href: "/admin/incidents", icon: ShieldAlert },
    ],
  },
  {
    title: "Administration",
    links: [
      { label: "Settings", href: "/admin/settings", icon: Settings },
      { label: "Platform Health", href: "/admin/health", icon: Activity, superAdminOnly: true },
      { label: "Kadao Fees", href: "/admin/fees", icon: Percent },
      { label: "Users", href: "/admin/users", icon: Users },
      { label: "Activity Log", href: "/admin/activity", icon: History },
      { label: "Data Console", href: "/admin/data", icon: Table2, superAdminOnly: true },
      { label: "Demo Data", href: "/admin/demo", icon: Database, superAdminOnly: true },
    ],
  },
] as const;

export type AdminSection = (typeof navigation)[number]["links"][number]["label"];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const profile = useQuery(api.me.profile, {});
  const name = profile?.name;
  const initials = name?.split(/\s+/).slice(0, 2).map((word) => word[0]).join("");
  const isSuperAdmin = profile?.activeRole === "super_admin";
  const isAdmin = isSuperAdmin || profile?.activeRole === "admin";
  const waiting = useQuery(api.partners.openCount, isAdmin ? {} : "skip");
  const leads = useQuery(api.partnerLeads.newCount, isAdmin ? {} : "skip");
  const inquiries = useQuery(api.listingInquiries.newCount, isAdmin ? {} : "skip");
  const unread = useQuery(api.notifications.unreadCount, isAdmin ? {} : "skip");

  const brand = (
    <Link href="/admin" className="flex min-w-0 items-center gap-2">
      <AppIcon size={32} />
      <span className="text-xl font-bold tracking-tighter text-primary">Kadao</span>
      <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold uppercase text-primary">Admin</span>
    </Link>
  );

  const sections = navigation.map(({ title, links: items }) => ({
    title,
    links: items.filter((item) => !("superAdminOnly" in item) || isSuperAdmin).map(({ label, href, icon }) => ({ label, href, icon })),
  }));

  // The drawer copy of the links skips Ctrl+K, so one key press opens one search.
  const links = (inDrawer: boolean) => (
    <div className="flex flex-col gap-4">
      <AdminSearch sections={sections} shortcut={!inDrawer} />
      {sections.map(({ title, links: items }) => (
        <SidebarGroup key={title} label={title}>
          {items.map(({ label, icon: Icon, href }) => (
            <li key={href}>
              <Link href={href} aria-current={pathname === href ? "page" : undefined} className={`flex min-h-11 items-center gap-2.5 rounded-xl px-4 py-2 text-sm font-semibold transition lg:min-h-10 ${pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)) ? "bg-primary text-white" : "text-muted hover:bg-primary-soft hover:text-primary"}`}>
                <Icon className="shrink-0" size={18} aria-hidden="true" />
                {label}
                {href === "/admin/updates" && unread ? <span className="ml-auto rounded-full bg-danger px-2 text-xs font-bold text-white">{unread > 99 ? "99+" : unread}<span className="sr-only"> unread</span></span> : null}
                {href === "/admin/leads" && leads ? <span className="ml-auto rounded-full bg-accent px-2 text-xs font-bold text-on-accent">{leads}<span className="sr-only"> new</span></span> : null}
                {href === "/admin/listing-inquiries" && inquiries ? <span className="ml-auto rounded-full bg-accent px-2 text-xs font-bold text-on-accent">{inquiries}<span className="sr-only"> new</span></span> : null}
                {href === "/admin/applications" && waiting ? <span className="ml-auto rounded-full bg-accent px-2 text-xs font-bold text-on-accent">{waiting}<span className="sr-only"> to check</span></span> : null}
              </Link>
            </li>
          ))}
        </SidebarGroup>
      ))}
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
