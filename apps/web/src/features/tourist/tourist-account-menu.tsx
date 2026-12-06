"use client";

import { ChevronDown, LayoutDashboard, LogOut, Settings, UserRound } from "lucide-react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { useEffect, useRef } from "react";

import { Card } from "@/components/ui/card";
import { SignOutButton } from "@/features/auth/sign-out-button";

const item = "flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-ink hover:bg-primary-soft";

export function TouristAccountMenu({ name, showDashboard = false }: { name?: string; showDashboard?: boolean }) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const initials = name?.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();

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
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">Explorer</span>
        </span>
        <ChevronDown size={14} className="ml-1 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <Card className="absolute right-0 z-30 mt-2 w-48 rounded-2xl p-1.5 shadow-lg">
        {showDashboard && <Link href="/dashboard" className={item} onClick={close}><LayoutDashboard size={16} aria-hidden="true" /> Dashboard</Link>}
        <Link href="/dashboard/account#profile" className={item} onClick={close}><UserRound size={16} aria-hidden="true" /> Profile</Link>
        <Link href="/dashboard/account#settings" className={item} onClick={close}><Settings size={16} aria-hidden="true" /> Settings</Link>
        <div className="my-1 border-t border-line" />
        <SignOutButton className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-danger hover:bg-danger-soft">
          <LogOut size={16} aria-hidden="true" /> Sign out
        </SignOutButton>
      </Card>
    </details>
  );
}
