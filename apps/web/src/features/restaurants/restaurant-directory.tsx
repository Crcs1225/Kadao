"use client";

import { countOf } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TrustedBadge } from "@/components/ui/trusted-badge";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { Bike, Clock3, MapPin, PartyPopper, Search, ShoppingBag, UtensilsCrossed, Utensils } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { pesoExact } from "@/lib/format";
import { HeartButton } from "@/features/favorites/heart-button";
import { Loading } from "@/components/ui/loading";
import { LoadOlder } from "@/features/tourist/tourist-ui";
import { Choice, Choices } from "@/components/ui/choices";

export type Restaurant = FunctionReturnType<typeof api.restaurants.list>["page"][number];
type Method = Restaurant["methods"][number];

export const METHOD_LABEL: Record<Method, string> = { dine_in: "Dine-in", pickup: "Pickup", delivery: "Delivery" };
export const METHOD_ICON = { dine_in: Utensils, pickup: ShoppingBag, delivery: Bike } as const;

const SERVICES = [
  { id: "all", label: "All" },
  { id: "preorder", label: "Meal pre-order" },
  { id: "event", label: "Event place" },
] as const;
type Service = (typeof SERVICES)[number]["id"];

const PAGE = 12;

const range = (r: NonNullable<Restaurant["priceRange"]>) => (r.min === r.max ? pesoExact(r.min) : `${pesoExact(r.min)} – ${pesoExact(r.max)}`);


/**
 * Restaurants of the town with search and filters. Shared by the public site and the tourist dashboard.
 * `initial`: the whole list as the server read it, shown until the live list is as long.
 */
export function RestaurantDirectory({ basePath, initial }: { basePath: "/restaurants" | "/dashboard/restaurants"; initial?: Restaurant[] | null }) {
  const tenantSlug = useCatalogTenant();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [service, setService] = useState<Service>("all");
  const [method, setMethod] = useState<Method | "any">("any");
  // Search on the server a moment after the customer stops typing.
  useEffect(() => {
    const id = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const unfiltered = !search && service === "all" && method === "any";
  const wanted = Math.max(PAGE, unfiltered && initial ? initial.length : 0);
  const { results: live, status, loadMore } = usePaginatedQuery(api.restaurants.list,
    { tenantSlug, q: search, service, method: service === "event" ? "any" : method }, { initialNumItems: PAGE });
  // Filters apply after paging, so a page can come back short: keep loading until a screenful shows.
  useEffect(() => {
    if (status === "CanLoadMore" && live.length < wanted) loadMore(PAGE);
  }, [status, live.length, wanted, loadMore]);
  const fromServer = unfiltered && initial?.length && status !== "Exhausted" && live.length < initial.length ? initial : null;
  const results = fromServer ?? live;
  const shown = useMemo(() => [...results]
    .sort((a, b) => Number(b.methods.length > 0) - Number(a.methods.length > 0) || a.name.localeCompare(b.name)), [results]);
  const restaurants = status === "LoadingFirstPage" && !fromServer ? undefined : results;

  return (
    <div className="min-w-0 space-y-5">
      <div className="space-y-3 rounded-[2rem] border border-line bg-white p-4 shadow-soft sm:p-5">
        <label className="relative block">
          <span className="sr-only">Search restaurants</span>
          <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, cuisine or dish (e.g. seafood, desserts)"
            className="h-12 w-full rounded-full border border-line bg-cream pr-4 pl-11 text-base text-ink outline-none focus:border-primary" />
        </label>
        <Choices value={String(service)} className="flex flex-wrap items-center gap-2" aria-label="Service">
          {SERVICES.map((s) => (
            <Choice key={s.id} value={String(s.id)} onClick={() => setService(s.id)}>
              {s.id === "event" ? <PartyPopper size={15} aria-hidden /> : null}{s.label}
            </Choice>
          ))}
        </Choices>
        {service !== "event" ? (
          <Choices value={String(method)} className="flex flex-wrap items-center gap-2" aria-label="How you get your meal">
            <span className="mr-1 text-xs font-bold tracking-wider text-muted uppercase">Get it by</span>
            <Choice value={String("any")} onClick={() => setMethod("any")}>Any</Choice>
            {(Object.keys(METHOD_LABEL) as Method[]).map((m) => {
              const Icon = METHOD_ICON[m];
              return <Choice key={m} value={String(m)} onClick={() => setMethod(m)}><Icon size={15} aria-hidden />{METHOD_LABEL[m]}</Choice>;
            })}
          </Choices>
        ) : null}
      </div>

      {restaurants === undefined ? <Loading label="Loading restaurants…" /> : (
        <>
          <p className="text-sm text-muted" aria-live="polite">{shown.length} {shown.length === 1 ? "restaurant" : "restaurants"}{status === "Exhausted" || fromServer ? "" : " so far"}</p>
          {shown.length === 0 && status === "Exhausted" ? (
            <div className="rounded-[2rem] border border-dashed border-line bg-white p-8 text-center">
              <p className="font-bold text-ink">No restaurant matches.</p>
              <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline mt-3 text-sm text-primary" onClick={() => { setQ(""); setService("all"); setMethod("any"); }}>Clear search and filters</Button>
            </div>
          ) : (
            <ul className="grid gap-5 md:grid-cols-2">
              {shown.map((r) => (
                <li key={r._id} className="relative">
                  <HeartButton kind="restaurant" targetId={r._id} name={r.name} className="absolute top-3 right-3 z-10" />
                  <Link href={`${basePath}/${r._id}`} className="flex h-full flex-col gap-4 rounded-[2rem] border border-line bg-white p-4 shadow-soft transition-shadow hover:shadow-lg sm:flex-row sm:p-5">
                    {r.photoUrl ? (
                      // Owner photos come from Convex storage (signed URLs), so a plain <img>.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img loading="lazy" decoding="async" src={r.photoUrl} alt="" className="h-36 w-full shrink-0 rounded-2xl object-cover sm:size-24" />
                    ) : <span className="grid h-24 w-full shrink-0 place-items-center rounded-2xl bg-pink/50 sm:size-24"><UtensilsCrossed className="text-primary" aria-hidden /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-bold text-ink">{r.name}{r.trusted ? <TrustedBadge className="ml-2" /> : r.verified ? <VerifiedBadge className="ml-2" /> : null}</span>
                      <span className="block text-sm font-semibold text-primary">{r.cuisine}</span>
                      <span className="mt-1 line-clamp-2 block text-sm text-muted">{r.description}</span>
                      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden />{r.address}</span>
                        {r.openingHours ? <span className="inline-flex items-center gap-1"><Clock3 size={13} aria-hidden />{r.openingHours}</span> : null}
                      </span>
                      <span className="mt-3 flex flex-wrap gap-1.5">
                        {r.methods.map((m) => <span key={m} className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary">{METHOD_LABEL[m]}{m === "delivery" && r.deliveryFee ? ` · ${pesoExact(r.deliveryFee)}` : ""}</span>)}
                        {r.acceptsEvents ? <span className="rounded-full bg-pink/60 px-2.5 py-0.5 text-xs font-bold text-ink">Events up to {r.eventCapacity}</span> : null}
                        {r.methods.length === 0 && !r.acceptsEvents && r.dishes > 0 ? <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-bold text-muted">See the menu</span> : null}
                      </span>
                      {r.dishes > 0 ? <span className="mt-2 block text-sm font-semibold text-ink">{countOf(r.dishes, "dish", "dishes")}{r.priceRange ? ` · ${range(r.priceRange)}` : ""}</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {fromServer ? null : <LoadOlder status={status} onLoad={() => loadMore(PAGE)} label="Show more restaurants" />}
        </>
      )}
    </div>
  );
}
