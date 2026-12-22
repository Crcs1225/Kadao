"use client";

import { api } from "@kadao/backend/api";
import type { LaunchService } from "@kadao/core";
import { useQuery } from "convex/react";
import { Building2, Car, Map as MapIcon, Route, Utensils } from "lucide-react";

import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { CatalogErrorBoundary } from "@/features/site/public-catalog-gate";
import { TENANT } from "@/features/site/site-parts";
import { COMING_SOON } from "@/features/coming-soon/services";

const services = [
  { id: "rides", label: "Ride", href: "/dashboard/book", icon: Car, tone: "bg-primary/20" },
  { id: "stays", label: "Stay", href: "/resorts", icon: Building2, tone: "bg-accent/70" },
  { id: "restaurants", label: "Eat", href: "/restaurants", icon: Utensils, tone: "bg-pink" },
  { id: "guides", label: "Guides", href: "/guides", icon: MapIcon, tone: "bg-cream" },
  { id: "tours", label: "Day tours", href: "/discover#tours", icon: Route, tone: "bg-accent/50" },
] as const satisfies readonly { id: LaunchService; label: string; href: string; icon: typeof Car; tone: string }[];

/** Shorter names for the hero icons only; the coming-soon pages keep their full names. */
const HERO_LABEL: Record<string, string> = { entertainment: "Fun" };

export function HeroServices() {
  return <CatalogErrorBoundary fallback={<></>}><ServiceLinks /></CatalogErrorBoundary>;
}

function ServiceLinks() {
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug: TENANT });
  const item = "flex h-full flex-col items-center gap-2 rounded-input text-center text-[11px] font-bold leading-tight sm:text-xs";
  return (
    <nav aria-label="Explore Kadao services" className="mt-6">
      <ul className="grid max-w-[27rem] grid-cols-4 gap-2 sm:max-w-none sm:grid-cols-7 sm:gap-3">
        {services.map(({ id, label, href, icon: Icon, tone }) => {
          const contents = <><span className={`grid size-11 place-items-center rounded-input sm:size-13 ${tone}`}><Icon size={22} aria-hidden /></span>{label}</>;
          return <li key={id}>
            {launch?.services?.[id] === false
              ? <span className={`${item} text-muted`}>{contents}<span className="text-[10px]">Coming soon</span></span>
              : <Link href={href} className={`${item} hover:brightness-95`}>{contents}</Link>}
          </li>;
        })}
        {/* Coming soon (decided 2026-12-14): always open their page, where tourists ask to be told and businesses ask to join. */}
        {Object.entries(COMING_SOON).map(([key, { label, path, icon: Icon }]) => (
          <li key={path}>
            <Link href={path} className={`${item} text-muted hover:brightness-95`}>
              <span className="grid size-11 place-items-center rounded-input border border-dashed border-line bg-white sm:size-13"><Icon size={22} aria-hidden /></span>
              {HERO_LABEL[key] ?? label}<span className="text-[10px]">Coming soon</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
