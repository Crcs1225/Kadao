"use client";

import { api } from "@kadao/backend/api";
import type { Role } from "@kadao/core";
import { useMutation } from "convex/react";
import { ChevronDown, LayoutDashboard, LogOut, Settings, UserRound } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { useEffect, useRef, useState } from "react";

import { Card } from "@/components/ui/card";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { homeForRole } from "@/lib/consoles";
import { errorText } from "@/lib/errors";

const item = "flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-ink hover:bg-primary-soft";

const dashboardLabels: Record<Role, string> = {
  tourist: "Customer dashboard",
  admin: "Admin dashboard",
  super_admin: "Super admin dashboard",
  driver: "Driver dashboard",
  resort: "Resort dashboard",
  restaurant: "Restaurant dashboard",
  guide: "Guide dashboard",
  toda_dispatcher: "TODA dispatcher",
  lgu_viewer: "LGU dashboard",
  accountant: "Accountant dashboard",
};

type AccountProfile = { name: string; roles: Role[]; activeRole: Role; suspended: boolean };

export function TouristAccountMenu({ profile, showDashboard = false }: { profile: AccountProfile; showDashboard?: boolean }) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const switchRole = useMutation(api.me.switchRole);
  const [pendingRole, setPendingRole] = useState<Role | null>(null);
  const [error, setError] = useState("");
  const { name, activeRole } = profile;
  const roles = profile.suspended ? [] : [...new Set(profile.roles)];
  const otherRoles = roles.length > 1 ? roles.filter((role) => role !== "tourist") : [];
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();

  useEffect(() => {
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !details.current?.contains(event.target) && details.current) {
        details.current.open = false;
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, []);

  function close() {
    if (details.current) details.current.open = false;
  }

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

  return (
    <details ref={details} className="group relative min-w-0" onKeyDown={(event) => {
      if (event.key === "Escape" && details.current?.open && !(event.target instanceof Element && event.target.closest("dialog[open]"))) {
        event.preventDefault();
        close();
        trigger.current?.focus();
      }
    }}>
      <summary ref={trigger} className="flex min-h-12 max-w-full cursor-pointer list-none items-center gap-2 rounded-full sm:gap-3 border border-white bg-white px-2 py-1.5 sm:px-2.5 sm:pr-4 text-left shadow-soft hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-extrabold text-primary">{initials || "K"}</span>
        <span className="min-w-0">
          <span className="block max-w-24 truncate sm:max-w-36 text-sm font-bold text-ink">{name ?? "Account"}</span>
          <span className="block max-w-24 truncate text-[10px] font-semibold uppercase tracking-wider text-muted sm:max-w-36">{activeRole === "tourist" ? "Explorer" : dashboardLabels[activeRole]}</span>
        </span>
        <ChevronDown size={14} className="ml-1 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <Card className="fixed inset-x-4 z-30 mt-2 max-h-[55dvh] overflow-y-auto rounded-2xl p-1.5 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:w-60">
        {activeRole === "tourist" ? <>
          {showDashboard && <Link href="/dashboard" className={item} onClick={close}><LayoutDashboard size={16} aria-hidden="true" /> Dashboard</Link>}
          <Link href="/dashboard/account#profile" className={item} onClick={close}><UserRound size={16} aria-hidden="true" /> Profile</Link>
          <Link href="/dashboard/account#settings" className={item} onClick={close}><Settings size={16} aria-hidden="true" /> Settings</Link>
        </> : <>
          <button type="button" className={item} disabled={pendingRole !== null} onClick={() => void openDashboard("tourist")}>
            <LayoutDashboard size={16} aria-hidden="true" /> Customer dashboard
          </button>
          <button type="button" className={item} disabled={pendingRole !== null} onClick={() => void openDashboard("tourist", "/dashboard/account#profile")}>
            <UserRound size={16} aria-hidden="true" /> Profile
          </button>
          <button type="button" className={item} disabled={pendingRole !== null} onClick={() => void openDashboard("tourist", "/dashboard/account#settings")}>
            <Settings size={16} aria-hidden="true" /> Settings
          </button>
        </>}
        {otherRoles.length > 0 && (
          <div className="my-1 border-t border-line pt-1">
            <p className="px-3 py-1 text-xs font-semibold text-muted">Your dashboards</p>
            {otherRoles.map((role) => (
              <button key={role} type="button" className={item} disabled={pendingRole !== null} onClick={() => void openDashboard(role)}>
                <LayoutDashboard size={16} aria-hidden="true" />
                {dashboardLabels[role]}
              </button>
            ))}
          </div>
        )}
        {pendingRole && <p role="status" className="px-3 py-1 text-xs text-muted">Opening {dashboardLabels[pendingRole]}…</p>}
        {error && <p role="alert" className="px-3 py-1 text-xs text-danger">{error}</p>}
        <div className="my-1 border-t border-line" />
        <SignOutButton className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-danger hover:bg-danger-soft">
          <LogOut size={16} aria-hidden="true" /> Sign out
        </SignOutButton>
      </Card>
    </details>
  );
}
