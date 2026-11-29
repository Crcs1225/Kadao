"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { KeyRound, LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { allowedConsoles } from "@/lib/consoles";
import { SignOutButton } from "@/features/auth/sign-out-button";

/**
 * Console layout. Desktop: a fixed left sidebar. Phone and small tablet: a top bar whose menu
 * button opens the same links as a panel, so nothing is pushed off-screen.
 */
export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const profile = useQuery(api.me.profile, isAdminRoute ? "skip" : {});
  const [menu, setMenu] = useState<{ open: boolean; at: string }>({ open: false, at: pathname });
  // Following a link closes the menu (derived from the path, no effect needed).
  const open = menu.open && menu.at === pathname;
  const items = profile && !profile.suspended ? allowedConsoles(profile.activeRole) : [];
  const link = (active: boolean) =>
    `flex min-h-11 items-center gap-2 rounded-input px-3 text-sm font-semibold md:min-h-9 ${active ? "bg-primary-soft text-primary" : "text-muted hover:bg-cream"}`;

  if (isAdminRoute) return <>{children}</>;

  return (
    <div className="flex min-w-0 flex-1 flex-col md:flex-row">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-white px-4 py-2 md:hidden">
        <Link href="/console" className="py-2 font-extrabold text-ink">
          Kadao
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="console-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setMenu({ open: !open, at: pathname })}
          className="flex size-11 items-center justify-center rounded-input text-ink hover:bg-cream"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </header>

      <nav
        id="console-nav"
        aria-label="Consoles"
        className={`${open ? "flex" : "hidden"} sticky top-[61px] z-10 max-h-[calc(100dvh-61px)] flex-col gap-1 overflow-y-auto border-b border-line bg-white p-3 shadow-soft md:static md:flex md:max-h-none md:w-60 md:shrink-0 md:border-b-0 md:border-r md:shadow-none`}
      >
        <Link href="/console" className="hidden px-3 py-2 font-extrabold text-ink md:block">
          Kadao
        </Link>
        {items.map((c) => (
          <Link key={c.href} href={c.href} aria-current={pathname.startsWith(c.href) ? "page" : undefined} className={link(pathname.startsWith(c.href))}>
            {c.title}
          </Link>
        ))}
        <div className="mt-2 border-t border-line pt-2 md:mt-auto md:border-t-0 md:pt-0">
          {profile ? (
            <div className="px-3 py-2 text-xs text-muted">
              Signed in as <span className="font-bold text-ink">{profile.name}</span>
            </div>
          ) : null}
          <Link href="/account" aria-current={pathname === "/account" ? "page" : undefined} className={link(pathname === "/account")}>
            <KeyRound size={16} /> Change password
          </Link>
          <SignOutButton
            className="flex min-h-11 w-full items-center gap-2 rounded-input px-3 text-sm font-semibold text-danger hover:bg-danger-soft md:min-h-9"
          >
            <LogOut size={16} /> Sign out
          </SignOutButton>
        </div>
      </nav>
      <main className="min-w-0 flex-1 bg-cream p-4 sm:p-6">{children}</main>
    </div>
  );
}
