"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ArrowLeft, Clock3, MapPin, Phone, UtensilsCrossed, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { pesoExact } from "@/lib/format";

import { Band, PageHero, TENANT } from "./site-parts";

const range = (r: { min: number; max: number } | null) => (r ? (r.min === r.max ? pesoExact(r.min) : `${pesoExact(r.min)} – ${pesoExact(r.max)}`) : "Menu coming soon");

function Photo({ url, name, className }: { url: string | null; name: string; className: string }) {
  return url ? (
    // Owner-uploaded photos come from Convex storage (signed URLs), so a plain <img> is used.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={name} className={`${className} object-cover`} />
  ) : (
    <span className={`${className} flex items-center justify-center bg-pink/50`} aria-hidden>
      <UtensilsCrossed size={28} className="text-primary" />
    </span>
  );
}

/** Public list of approved restaurants (P2-12). Pre-ordering comes in P2-13. */
export function RestaurantsPage() {
  const restaurants = useQuery(api.restaurants.list, { tenantSlug: TENANT });
  return (
    <>
      <PageHero eyebrow="Restaurants in Bolinao" title="See the menu" accent="before you go.">
        Browse local restaurants and their menus with prices, then book a table and pre-order your meal in Kadao so it is ready when you arrive.
      </PageHero>
      <Band title="Restaurants on Kadao" intro="Every restaurant here was checked by the Kadao admin. Prices are set by each restaurant.">
        {restaurants === undefined ? (
          <p className="text-muted">Loading restaurants…</p>
        ) : restaurants.length === 0 ? (
          <p className="text-muted">No restaurants are listed yet.</p>
        ) : (
          <ul className="grid gap-6 md:grid-cols-2">
            {restaurants.map((r) => (
              <li key={r._id}>
                <Link href={`/restaurants/${r._id}`} className="flex h-full gap-5 rounded-[2rem] border border-line bg-white p-6 shadow-soft transition-shadow hover:shadow-lg">
                  <Photo url={r.photoUrl} name={r.name} className="size-20 shrink-0 rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-ink">{r.name}</h3>
                    <p className="text-sm font-semibold text-primary">{r.cuisine}</p>
                    <p className="mt-2 line-clamp-2 text-sm text-muted">{r.description}</p>
                    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden />{r.address}</span>
                      <span className="inline-flex items-center gap-1"><Clock3 size={13} aria-hidden />{r.openingHours}</span>
                    </p>
                    <p className="mt-3 text-sm font-semibold text-ink">{r.dishes} dishes · {range(r.priceRange)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Band>
    </>
  );
}

/** One restaurant and its menu, grouped by category. */
export function RestaurantMenuPage() {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const r = useQuery(api.restaurants.get, { tenantSlug: TENANT, restaurantId });

  if (r === undefined) return <p className="px-4 py-16 text-center text-muted sm:px-6">Loading…</p>;
  if (r === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-extrabold text-ink">This restaurant is not available</h1>
        <p className="mt-2 text-muted">It may be under review or no longer listed.</p>
        <Link href="/restaurants" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-semibold text-white">All restaurants</Link>
      </div>
    );
  }
  const categories = [...new Set(r.menu.map((i) => i.category))];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/restaurants" className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary">
        <ArrowLeft size={16} aria-hidden /> All restaurants
      </Link>
      <header className="flex flex-col gap-6 rounded-[2rem] border border-line bg-white p-6 shadow-soft sm:flex-row sm:items-center sm:p-8">
        <Photo url={r.photoUrl} name={r.name} className="h-40 w-full shrink-0 rounded-2xl sm:size-32" />
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{r.name}</h1>
          <p className="font-semibold text-primary">{r.cuisine}</p>
          {r.description ? <p className="mt-2 text-muted">{r.description}</p> : null}
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><MapPin size={14} aria-hidden />{r.address}</span>
            <span className="inline-flex items-center gap-1.5"><Clock3 size={14} aria-hidden />{r.openingHours}</span>
            {r.phone ? <a href={`tel:${r.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-primary underline"><Phone size={14} aria-hidden />{r.phone}</a> : null}
          </p>
        </div>
      </header>

      <p className="mt-6 rounded-2xl bg-primary-soft p-4 text-sm text-ink">
        {r.acceptsPreorders ? (
          <>Book a table and pre-order these dishes in Kadao: <Link href={`/dashboard/restaurants/${r._id}`} className="font-semibold text-primary underline">sign in and pre-order</Link>. You pay online; cancel before the kitchen starts for a full refund.</>
        ) : "This restaurant is not taking pre-orders right now. Use the menu to plan your visit; prices may change at the restaurant."}
      </p>

      {categories.length === 0 ? <p className="mt-8 text-muted">The menu is being prepared.</p> : null}
      {categories.map((c) => (
        <section key={c} className="mt-10" aria-labelledby={`cat-${c}`}>
          <h2 id={`cat-${c}`} className="mb-4 text-xl font-bold text-ink">{c}</h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {r.menu.filter((i) => i.category === c).map((i) => (
              <li key={i._id} className={`flex gap-4 rounded-[1.5rem] border border-line bg-white p-4 ${i.available ? "" : "opacity-60"}`}>
                {i.photoUrl ? <Photo url={i.photoUrl} name={i.name} className="size-20 shrink-0 rounded-xl" /> : null}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-ink">{i.name}</h3>
                    <p className="shrink-0 font-bold tabular-nums text-ink">{pesoExact(i.price)}</p>
                  </div>
                  {i.description ? <p className="mt-1 text-sm text-muted">{i.description}</p> : null}
                  <p className="mt-2 flex flex-wrap gap-2 text-xs">
                    {i.serves && i.serves > 1 ? <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-0.5 text-muted"><Users size={12} aria-hidden />Good for {i.serves}</span> : null}
                    {!i.available ? <span className="rounded-full bg-cream px-2 py-0.5 font-bold text-muted">Not available today</span> : null}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
