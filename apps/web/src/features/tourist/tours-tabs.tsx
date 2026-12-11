"use client";

import { Car, UserCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/dashboard/tours", label: "Day rides on suggested routes", icon: Car },
  { href: "/dashboard/guides", label: "Local guides", icon: UserCheck },
] as const;

/** One Tours section: suggested routes for half-day and whole-day rides, and LGU-certified local guides. */
export function ToursTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Tours" className="mb-6 flex gap-2 overflow-x-auto pb-1">
      {TABS.map((t) => {
        const on = pathname === t.href;
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${on ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary/40"}`}>
            <t.icon size={16} aria-hidden /> {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
