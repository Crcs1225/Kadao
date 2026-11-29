"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Banknote, ChartNoAxesColumn, LayoutDashboard, LogOut, MapPin, MessageSquare, Settings, ShieldAlert, UserCheck, Users, Building2, Database } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { SidebarGroup } from "@/components/ui/sidebar-group";
import { SignOutButton } from "@/features/auth/sign-out-button";

const navigation = [
  {
    title: "Overview",
    links: [
      { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
      { label: "Analytics", href: "/admin/analytics", icon: ChartNoAxesColumn },
    ],
  },
  {
    title: "Operations",
    links: [
      { label: "Driver Queue", href: "/admin/drivers", icon: UserCheck },
      { label: "Fare Management", href: "/admin/fares", icon: Banknote },
      { label: "Guides", href: "/admin/guides", icon: Users },
      { label: "Resorts", href: "/admin/resorts", icon: Building2 },
    ],
  },
  {
    title: "Safety",
    links: [
      { label: "Disputes", href: "/admin/disputes", icon: MessageSquare },
      { label: "Incidents", href: "/admin/incidents", icon: ShieldAlert },
    ],
  },
  {
    title: "Administration",
    links: [
      { label: "Settings", href: "/admin/settings", icon: Settings },
      { label: "Demo Data", href: "/admin/demo", icon: Database },
    ],
  },
] as const;

export type AdminSection = (typeof navigation)[number]["links"][number]["label"];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const profile = useQuery(api.me.profile, {});
  const name = profile?.name;
  const initials = name?.split(/\s+/).slice(0, 2).map((word) => word[0]).join("");

  return (
    <div className="min-h-screen w-full bg-white text-ink">
      <aside className="flex flex-col border-b border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:z-50 lg:w-64 lg:border-r lg:border-b-0">
        <Link href="/admin" className="mb-0 flex items-center gap-2 p-4 lg:mb-4 lg:p-6">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-white"><MapPin size={20} aria-hidden="true" /></span>
          <span className="text-xl font-bold tracking-tighter text-primary">Kadao</span>
          <span className="ml-auto rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold uppercase text-primary">Admin</span>
        </Link>
        <nav aria-label="Admin sections" className="grid grid-cols-2 content-start gap-4 px-4 pb-4 sm:grid-cols-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto">
          {navigation.map(({ title, links }) => (
            <SidebarGroup key={title} label={title}>
              {links.map(({ label, icon: Icon, href }) => (
                <li key={href}>
                  <Link href={href} aria-current={pathname === href ? "page" : undefined} className={`flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-semibold transition lg:px-4 ${pathname === href ? "bg-primary text-white" : "text-muted hover:bg-primary-soft hover:text-primary"}`}>
                    <Icon className="shrink-0" size={18} aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}
            </SidebarGroup>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/40 text-sm font-bold text-ink">{initials || "…"}</span>
            <Link href="/account" className="min-w-0">
              <span className="block truncate text-sm font-bold">{name ?? "Admin account"}</span>
              <span className="block text-xs text-muted">Administrator</span>
            </Link>
            <SignOutButton className="ml-auto rounded-lg p-2 text-muted hover:bg-danger-soft hover:text-danger" label="Sign out"><LogOut size={18} /></SignOutButton>
          </div>
        </div>
      </aside>
      <main className="flex min-h-screen min-w-0 flex-col lg:ml-64">{children}</main>
    </div>
  );
}
