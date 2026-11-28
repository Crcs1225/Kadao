"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { KeyRound, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { allowedConsoles } from "@/lib/consoles";

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const profile = useQuery(api.me.profile, {});
  const { signOut } = useAuthActions();
  const router = useRouter();
  const pathname = usePathname();
  const items = profile && !profile.suspended ? allowedConsoles(profile.activeRole) : [];

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <nav className="flex gap-1 overflow-x-auto border-b border-line bg-white p-3 md:w-60 md:flex-col md:border-b-0 md:border-r">
        <Link href="/" className="px-3 py-2 font-extrabold text-ink">
          Bolinao Travel
        </Link>
        {items.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className={`whitespace-nowrap rounded-input px-3 py-2 text-sm font-semibold ${pathname.startsWith(c.href) ? "bg-primary-soft text-primary" : "text-muted hover:bg-cream"}`}
          >
            {c.title}
          </Link>
        ))}
        <div className="md:mt-auto">
          {profile ? (
            <div className="hidden px-3 py-2 text-xs text-muted md:block">
              Signed in as <span className="font-bold text-ink">{profile.name}</span>
            </div>
          ) : null}
          <Link
            href="/account"
            className={`flex items-center gap-2 whitespace-nowrap rounded-input px-3 py-2 text-sm font-semibold ${pathname === "/account" ? "bg-primary-soft text-primary" : "text-muted hover:bg-cream"}`}
          >
            <KeyRound size={16} /> Change password
          </Link>
          <button
            onClick={() => void signOut().then(() => router.replace("/sign-in"))}
            className="flex items-center gap-2 whitespace-nowrap rounded-input px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-soft"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </nav>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
