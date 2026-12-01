"use client";

import { api } from "@kadao/backend/api";
import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Bike, Clock3, MapPin, PartyPopper, Search, ShoppingBag, UtensilsCrossed, Utensils } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { TENANT } from "@/features/site/site-parts";
import { pesoExact } from "@/lib/format";
import { HeartButton } from "@/features/favorites/heart-button";
import { Loading } from "@/components/ui/loading";

type Restaurant = FunctionReturnType<typeof api.restaurants.list>["page"][number];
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

const range = (r: Restaurant["priceRange"]) => (r ? (r.min === r.max ? pesoExact(r.min) : `${pesoExact(r.min)} – ${pesoExact(r.max)}`) : "Menu coming soon");

const pill = (on: boolean) =>
  `inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors ${on ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary"}`;

/** Restaurants of the town with search and filters. Shared by the public site and the tourist dashboard. */
export function RestaurantDirectory({ basePath }: { basePath: "/restaurants" | "/dashboard/restaurants" }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [service, setService] = useState<Service>("all");
  const [method, setMethod] = useState<Method | "any">("any");
  // Search on the server a moment after the customer stops typing.
  useEffect(() => {
    const id = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const { results, status, loadMore } = usePaginatedQuery(api.restaurants.list,
    { tenantSlug: TENANT, q: search, service, method: service === "event" ? "any" : method }, { initialNumItems: PAGE });
  // Filters apply after paging, so a page can come back short: keep loading until a screenful shows.
  useEffect(() => {
    if (status === "CanLoadMore" && results.length < PAGE) loadMore(PAGE);
  }, [status, results.length, loadMore]);
  const shown = useMemo(() => [...results]
    .sort((a, b) => Number(b.methods.length > 0) - Number(a.methods.length > 0) || a.name.localeCompare(b.name)), [results]);
  const restaurants = status === "LoadingFirstPage" ? undefined : results;

  return (
    <div className="min-w-0 space-y-5">
      <div className="space-y-3 rounded-[2rem] border border-line bg-white p-4 shadow-soft sm:p-5">
        <label className="relative block">
          <span className="sr-only">Search restaurants</span>
          <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, cuisine or dish (e.g. seafood, desserts)"
            className="h-12 w-full rounded-full border border-line bg-cream pr-4 pl-11 text-base text-ink outline-none focus:border-primary" />
        </label>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Service">
          {SERVICES.map((s) => (
            <button key={s.id} type="button" aria-pressed={service === s.id} className={pill(service === s.id)} onClick={() => setService(s.id)}>
              {s.id === "event" ? <PartyPopper size={15} aria-hidden /> : null}{s.label}
            </button>
          ))}
        </div>
        {service !== "event" ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="How you get your meal">
            <span className="mr-1 text-xs font-bold tracking-wider text-muted uppercase">Get it by</span>
            <button type="button" aria-pressed={method === "any"} className={pill(method === "any")} onClick={() => setMethod("any")}>Any</button>
            {(Object.keys(METHOD_LABEL) as Method[]).map((m) => {
              const Icon = METHOD_ICON[m];
              return <button key={m} type="button" aria-pressed={method === m} className={pill(method === m)} onClick={() => setMethod(m)}><Icon size={15} aria-hidden />{METHOD_LABEL[m]}</button>;
            })}
          </div>
        ) : null}
      </div>

      {restaurants === undefined ? <Loading label="Loading restaurants…" /> : (
        <>
          <p className="text-sm text-muted" aria-live="polite">{shown.length} {shown.length === 1 ? "restaurant" : "restaurants"}{status === "Exhausted" ? "" : " so far"}</p>
          {shown.length === 0 && status === "Exhausted" ? (
            <div className="rounded-[2rem] border border-dashed border-line bg-white p-8 text-center">
              <p className="font-bold text-ink">No restaurant matches.</p>
              <button type="button" className="mt-3 text-sm font-semibold text-primary underline" onClick={() => { setQ(""); setService("all"); setMethod("any"); }}>Clear search and filters</button>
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
                      <img src={r.photoUrl} alt="" className="h-36 w-full shrink-0 rounded-2xl object-cover sm:size-24" />
                    ) : <span className="grid h-24 w-full shrink-0 place-items-center rounded-2xl bg-pink/50 sm:size-24"><UtensilsCrossed className="text-primary" aria-hidden /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-bold text-ink">{r.name}</span>
                      <span className="block text-sm font-semibold text-primary">{r.cuisine}</span>
                      <span className="mt-1 line-clamp-2 block text-sm text-muted">{r.description}</span>
                      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden />{r.address}</span>
                        <span className="inline-flex items-center gap-1"><Clock3 size={13} aria-hidden />{r.openingHours}</span>
                      </span>
                      <span className="mt-3 flex flex-wrap gap-1.5">
                        {r.methods.map((m) => <span key={m} className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary">{METHOD_LABEL[m]}{m === "delivery" && r.deliveryFee ? ` · ${pesoExact(r.deliveryFee)}` : ""}</span>)}
                        {r.acceptsEvents ? <span className="rounded-full bg-pink/60 px-2.5 py-0.5 text-xs font-bold text-ink">Events up to {r.eventCapacity}</span> : null}
                        {r.methods.length === 0 && !r.acceptsEvents ? <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-bold text-muted">Menu only</span> : null}
                      </span>
                      <span className="mt-2 block text-sm font-semibold text-ink">{r.dishes} dishes · {range(r.priceRange)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {status === "CanLoadMore" || status === "LoadingMore" ? (
            <div className="text-center">
              <button type="button" className="min-h-11 rounded-full border border-line bg-white px-5 text-sm font-semibold text-ink hover:border-primary disabled:opacity-60"
                disabled={status === "LoadingMore"} onClick={() => loadMore(PAGE)}>{status === "LoadingMore" ? "Loading…" : "Show more restaurants"}</button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
