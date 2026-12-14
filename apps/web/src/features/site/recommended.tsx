"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { BedDouble, Compass, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { TrustedBadge } from "@/components/ui/trusted-badge";

import { Band, TENANT } from "./site-parts";

const KIND = {
  resort: { href: "/resorts", icon: BedDouble, label: "Stay" },
  restaurant: { href: "/restaurants", icon: UtensilsCrossed, label: "Restaurant" },
  guide: { href: "/guides", icon: Compass, label: "Guide" },
} as const;

/** "Recommended by Kadao" (G-08): Kadao Trusted places and guides. Shows nothing until there are some. */
export function RecommendedByKadao({ tint = "bg-white" }: { tint?: string }) {
  const items = useQuery(api.trust.recommended, { tenantSlug: TENANT });
  if (!items?.length) return null;
  return (
    <Band title="Recommended by Kadao" intro="Kadao Trusted: verified, with extra papers Kadao checked and that are still valid." tint={tint}>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const k = KIND[item.kind];
          return (
            <li key={`${item.kind}-${item.id}`}>
              <Link href={`${k.href}/${item.id}`} className="flex h-full items-center gap-4 rounded-[2rem] border border-line bg-white p-5 shadow-soft transition hover:border-primary">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-star/25"><k.icon size={22} className="text-ink" aria-hidden /></span>
                <span className="min-w-0">
                  <span className="block truncate text-lg font-bold text-ink">{item.name}</span>
                  <span className="block truncate text-sm text-muted">{k.label} · {item.detail}</span>
                  <TrustedBadge className="mt-1" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Band>
  );
}
