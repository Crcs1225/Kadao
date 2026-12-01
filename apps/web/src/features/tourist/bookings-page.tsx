"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowRight, BedDouble, Car, Compass, Map as MapIcon, PartyPopper, UserCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Pill } from "@/components/ui/console-ui";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";

import { button, card, PageTitle } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";

type Data = FunctionReturnType<typeof api.myBookings.list>;
type Row = Data["rows"][number];
type TypeFilter = "all" | Row["type"];

const TYPES: { id: TypeFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ride", label: "Rides" },
  { id: "tour", label: "Tours" },
  { id: "stay", label: "Stays" },
  { id: "restaurant", label: "Restaurants" },
  { id: "event", label: "Events" },
  { id: "guide", label: "Guides" },
];

const WHEN = [
  { id: "current", label: "Now and upcoming", phases: ["active", "upcoming"] },
  { id: "past", label: "Past", phases: ["past"] },
  { id: "closed", label: "Cancelled", phases: ["closed"] },
  { id: "all", label: "Everything", phases: ["active", "upcoming", "past", "closed"] },
] as const;
type When = (typeof WHEN)[number]["id"];

const ICON = { ride: Car, tour: MapIcon, stay: BedDouble, restaurant: UtensilsCrossed, event: PartyPopper, guide: UserCheck } as const;
const TYPE_LABEL = { ride: "Ride", tour: "Tour", stay: "Stay", restaurant: "Restaurant", event: "Event", guide: "Guide" } as const;

const pill = (on: boolean) =>
  `inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold ${on ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary/40"}`;

/** Every booking and order in one place: rides, tours, stays, restaurant orders, events and guide tours. */
export function BookingsPage() {
  // The type filter lives in the URL (?type=restaurant), so other pages can link here already filtered.
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const asked = params.get("type");
  const type: TypeFilter = TYPES.some((t) => t.id === asked) ? (asked as TypeFilter) : "all";
  const setType = (t: TypeFilter) => router.replace(t === "all" ? pathname : `${pathname}?type=${t}`, { scroll: false });
  const [when, setWhen] = useState<When>("current");
  const data = useQuery(api.myBookings.list, { type, today: manilaToday() });
  const phases = WHEN.find((w) => w.id === when)!.phases as readonly string[];
  const rows = data?.rows.filter((r) => phases.includes(r.phase)) ?? [];
  const toDo = data?.rows.filter((r) => r.action) ?? [];

  return (
    <div className="min-w-0">
      <PageTitle title="My bookings" actions={<Link href="/dashboard/book" className={button.primary}>Book something <ArrowRight size={16} aria-hidden /></Link>}>
        Rides, tours, stays, restaurant orders, events and guides in one place. Open one for its details, payment and receipt.
      </PageTitle>

      {toDo.length ? (
        <section aria-labelledby="todo" className="mb-5 rounded-[1.5rem] border border-warning/30 bg-warning-soft p-4">
          <h2 id="todo" className="mb-2 font-bold text-ink">Waiting for you ({toDo.length})</h2>
          <ul className="space-y-1.5">
            {toDo.map((r) => (
              <li key={r.key}>
                <Link href={r.href} className="flex flex-wrap items-center justify-between gap-2 text-sm hover:text-primary">
                  <span className="min-w-0"><span className="font-semibold text-ink">{r.action}</span> · {r.title}</span>
                  <ArrowRight size={15} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Type">
        {TYPES.map((t) => <button key={t.id} type="button" aria-pressed={type === t.id} className={`${pill(type === t.id)} shrink-0`} onClick={() => setType(t.id)}>{t.label}</button>)}
      </div>
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="When">
        {WHEN.map((w) => (
          <button key={w.id} type="button" aria-pressed={when === w.id} onClick={() => setWhen(w.id)}
            className={`min-h-9 rounded-full px-3 text-sm font-semibold ${when === w.id ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
            {w.label}{w.id === "current" && data ? ` (${data.counts.active + data.counts.upcoming})` : ""}
          </button>
        ))}
      </div>

      {data === undefined ? <Loading label="Loading your bookings…" /> : rows.length === 0 ? (
        <div className={`${card} text-center`}>
          <p className="font-semibold text-ink">{when === "current" ? "Nothing coming up." : "Nothing here."}</p>
          <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
            <Link href="/dashboard/book" className="font-semibold text-primary">Book a ride</Link>
            <Link href="/dashboard/tours" className="font-semibold text-primary">Tours</Link>
            <Link href="/dashboard/stays" className="font-semibold text-primary">Stays</Link>
            <Link href="/dashboard/restaurants" className="font-semibold text-primary">Restaurants</Link>
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {rows.map((r) => <BookingCard key={r.key} r={r} />)}
        </ul>
      )}
    </div>
  );
}

function BookingCard({ r }: { r: Row }) {
  const Icon = ICON[r.type] ?? Compass;
  return (
    <li>
      <Link href={r.href} className={`${card} grid h-full grid-cols-[auto_minmax(0,1fr)] items-start gap-3 p-4 transition hover:border-primary/40 sm:p-5`}>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft"><Icon size={22} className="text-primary" aria-hidden /></span>
        <span className="min-w-0">
          <span className="text-xs font-bold tracking-wider text-muted uppercase">{TYPE_LABEL[r.type]}</span>
          <span className="block font-bold break-words text-ink">{r.title}</span>
          <span className="block text-sm text-muted">{r.detail}</span>
          <span className="block text-xs text-muted">{manilaDateTime(r.at)}</span>
        </span>
        <span className="col-start-2 flex flex-wrap items-center justify-between gap-2">
          <Pill tone={r.tone}>{r.status}</Pill>
          <span className="flex items-center gap-3">
            {r.amount !== null ? <span className="font-bold text-ink tabular-nums">{pesoExact(r.amount)}</span> : null}
            {r.action ? <span className="text-sm font-bold text-primary">{r.action} →</span> : null}
          </span>
        </span>
      </Link>
    </li>
  );
}
