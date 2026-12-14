"use client";

import { api } from "@kadao/backend/api";
import type { Role } from "@kadao/core";
import { useMutation } from "convex/react";
import { ChevronDown, LayoutDashboard, LogOut, Settings, UserRound } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { useState } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SignOutConfirm } from "@/features/auth/sign-out-button";
import { homeForRole } from "@/lib/consoles";
import { errorText } from "@/lib/errors";

const item = "min-h-10 gap-2.5 rounded-xl px-3 font-semibold text-ink focus:bg-primary-soft";

const dashboardLabels: Record<Role, string> = {
  tourist: "Customer dashboard",
  admin: "Admin dashboard",
  super_admin: "Super admin dashboard",
  driver: "Driver dashboard",
  resort: "Resort dashboard",
  restaurant: "Restaurant dashboard",
  guide: "Guide dashboard",
  toda_dispatcher: "Dispatcher",
  lgu_viewer: "LGU dashboard",
  accountant: "Accountant dashboard",
};

type AccountProfile = { name: string; roles: Role[]; activeRole: Role; suspended: boolean };

export function TouristAccountMenu({ profile, showDashboard = false }: { profile: AccountProfile; showDashboard?: boolean }) {
  const switchRole = useMutation(api.me.switchRole);
  const [pendingRole, setPendingRole] = useState<Role | null>(null);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const { name, activeRole } = profile;
  const roles = profile.suspended ? [] : [...new Set(profile.roles)];
  const otherRoles = roles.length > 1 ? roles.filter((role) => role !== "tourist") : [];
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();

  async function openDashboard(role: Role, href = homeForRole(role)) {
    if (pendingRole || !roles.includes(role)) return;
    setError("");
    setPendingRole(role);
    try {
      if (role !== activeRole) await switchRole({ role });
      // Start a new request so the route guard reads the newly active role.
      window.location.assign(href);
    } catch (error) {
      setError(errorText(error));
      setPendingRole(null);
    }
  }

  /** Keeps the menu open while the dashboard opens, so "Opening…" or an error stays in view. */
  const open = (role: Role, href?: string) => (event: Event) => {
    event.preventDefault();
    void openDashboard(role, href);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="group flex min-h-12 max-w-full min-w-0 items-center gap-2 rounded-full border border-white bg-white px-2 py-1.5 text-left shadow-soft outline-none hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-3 sm:px-2.5 sm:pr-4">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-extrabold text-primary">{initials || "K"}</span>
          <span className="min-w-0">
            <span className="block max-w-24 truncate text-sm font-bold text-ink sm:max-w-36">{name ?? "Account"}</span>
            <span className="block max-w-24 truncate text-[10px] font-semibold uppercase tracking-wider text-muted sm:max-w-36">{activeRole === "tourist" ? "Explorer" : dashboardLabels[activeRole]}</span>
          </span>
          <ChevronDown size={14} className="ml-1 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} collisionPadding={16} className="max-h-[55dvh] w-[calc(100vw-2rem)] rounded-2xl p-1.5 shadow-lg sm:w-60">
          {activeRole === "tourist" ? <>
            {showDashboard && <DropdownMenuItem asChild className={item}><Link href="/dashboard"><LayoutDashboard size={16} aria-hidden="true" /> Dashboard</Link></DropdownMenuItem>}
            <DropdownMenuItem asChild className={item}><Link href="/dashboard/account#profile"><UserRound size={16} aria-hidden="true" /> Profile</Link></DropdownMenuItem>
            <DropdownMenuItem asChild className={item}><Link href="/dashboard/account#settings"><Settings size={16} aria-hidden="true" /> Settings</Link></DropdownMenuItem>
          </> : <>
            <DropdownMenuItem className={item} disabled={pendingRole !== null} onSelect={open("tourist")}>
              <LayoutDashboard size={16} aria-hidden="true" /> Customer dashboard
            </DropdownMenuItem>
            <DropdownMenuItem className={item} disabled={pendingRole !== null} onSelect={open("tourist", "/dashboard/account#profile")}>
              <UserRound size={16} aria-hidden="true" /> Profile
            </DropdownMenuItem>
            <DropdownMenuItem className={item} disabled={pendingRole !== null} onSelect={open("tourist", "/dashboard/account#settings")}>
              <Settings size={16} aria-hidden="true" /> Settings
            </DropdownMenuItem>
          </>}
          {otherRoles.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="px-3 py-1 text-xs font-semibold text-muted">Your dashboards</DropdownMenuLabel>
              {otherRoles.map((role) => (
                <DropdownMenuItem key={role} className={item} disabled={pendingRole !== null} onSelect={open(role)}>
                  <LayoutDashboard size={16} aria-hidden="true" />
                  {dashboardLabels[role]}
                </DropdownMenuItem>
              ))}
            </>
          )}
          {pendingRole && <p role="status" className="px-3 py-1 text-xs text-muted">Opening {dashboardLabels[pendingRole]}…</p>}
          {error && <p role="alert" className="px-3 py-1 text-xs text-danger">{error}</p>}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" className={`${item} text-danger focus:bg-danger-soft`} onSelect={() => setSigningOut(true)}>
            <LogOut size={16} aria-hidden="true" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SignOutConfirm open={signingOut} onOpenChange={setSigningOut} />
    </>
  );
}
