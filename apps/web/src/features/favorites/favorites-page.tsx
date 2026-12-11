"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BedDouble, Car, Heart, Map as MapIcon, Soup, Star, UserCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { card, PageTitle } from "@/features/tourist/tourist-ui";
import { pesoExact } from "@/lib/format";

import { HeartButton } from "./heart-button";
import { Loading } from "@/components/ui/loading";
import { Choice, Choices } from "@/components/ui/choices";

type Data = FunctionReturnType<typeof api.favorites.list>;
type Item = Data["items"][number];
type Tab = "all" | "driver" | Item["kind"];

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "driver", label: "Drivers" },
  { id: "stay", label: "Stays" },
  { id: "restaurant", label: "Restaurants" },
  { id: "dish", label: "Food" },
  { id: "tour", label: "Tours" },
  { id: "guide", label: "Guides" },
];
const ICON = { stay: BedDouble, restaurant: UtensilsCrossed, dish: Soup, tour: MapIcon, guide: UserCheck } as const;
const KIND_LABEL = { stay: "Stay", restaurant: "Restaurant", dish: "Food", tour: "Tour", guide: "Guide" } as const;

/** Everything the tourist saved: drivers, stays, restaurants, dishes, tours and guides. */
export function FavoritesPage() {
  const data = useQuery(api.favorites.list, {});
  const [tab, setTab] = useState<Tab>("all");
  const items = data?.items.filter((i) => tab === "all" || tab === i.kind) ?? [];
  const drivers = tab === "all" || tab === "driver" ? data?.drivers ?? [] : [];
  const empty = data !== undefined && items.length === 0 && drivers.length === 0;

  return (
    <div className="min-w-0">
      <PageTitle title="Favorites">Tap the heart on a stay, restaurant, dish, tour or guide to save it here. Favorite drivers come from your dashboard&apos;s driver list.</PageTitle>
      <Choices value={String(tab)} className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Kind">
        {TABS.map((t) => (
          <Choice plain key={t.id} value={String(t.id)} onClick={() => setTab(t.id)}
            className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-semibold ${tab === t.id ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary/40"}`}>{t.label}</Choice>
        ))}
      </Choices>
      {data === undefined ? <Loading label="Loading favorites…" /> : empty ? (
        <div className={`${card} text-center`}>
          <Heart className="mx-auto text-muted" aria-hidden />
          <p className="mt-2 font-semibold text-ink">Nothing saved here yet.</p>
          <p className="mt-1 text-sm text-muted">Browse <Link href="/dashboard/stays" className="font-semibold text-primary">stays</Link>, <Link href="/dashboard/restaurants" className="font-semibold text-primary">restaurants</Link>, <Link href="/dashboard/tours" className="font-semibold text-primary">tours</Link> or <Link href="/guides" className="font-semibold text-primary">guides</Link>.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {drivers.map((d) => <DriverCard key={d.driverId} d={d} />)}
          {items.map((i) => <ItemCard key={`${i.kind}:${i.targetId}`} i={i} />)}
        </ul>
      )}
    </div>
  );
}

function ItemCard({ i }: { i: Item }) {
  const Icon = ICON[i.kind];
  return (
    <li className="relative min-w-0">
      <Link href={i.href} className={`${card} flex h-full min-w-0 items-center gap-3 p-3 pr-14 transition hover:border-primary/40`}>
        {i.image ? (
          // Convex storage or bundled demo photo.
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={i.image} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
        ) : <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><Icon size={24} aria-hidden /></span>}
        <span className="min-w-0 flex-1">
          <span className="text-xs font-bold tracking-wider text-muted uppercase">{KIND_LABEL[i.kind]}</span>
          <span className="block truncate font-bold text-ink">{i.title}</span>
          <span className="line-clamp-2 block text-sm text-muted">{i.subtitle}{i.price !== null ? ` · ${pesoExact(i.price)}` : ""}</span>
        </span>
      </Link>
      <HeartButton kind={i.kind} targetId={i.targetId} name={i.title} className="absolute top-1/2 right-3 -translate-y-1/2" />
    </li>
  );
}

function DriverCard({ d }: { d: Data["drivers"][number] }) {
  const save = useMutation(api.touristDrivers.setFavorite);
  return (
    <li className={`${card} relative flex min-w-0 items-center gap-3 p-3 pr-14`}>
      {d.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img loading="lazy" decoding="async" src={d.photoUrl} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
      ) : <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><Car size={24} aria-hidden /></span>}
      <span className="min-w-0">
        <span className="text-xs font-bold tracking-wider text-muted uppercase">Driver</span>
        <span className="block font-bold text-ink">{d.name}</span>
        <span className="flex items-center gap-1 text-sm text-muted"><Star size={13} className="text-warning" aria-hidden />{d.rating.toFixed(1)} · {d.vehicle}</span>
      </span>
      <button type="button" aria-pressed="true" aria-label={`Remove ${d.name} from favorites`} onClick={() => void save({ driverId: d.driverId, favorite: false })}
        className="absolute top-1/2 right-3 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-danger"><Heart size={18} fill="currentColor" aria-hidden /></button>
    </li>
  );
}
