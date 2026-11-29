"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { Car, Map as MapIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { manilaDateTime, pesoExact } from "@/lib/format";

import { ACTIVE, card, PageTitle, StatusPill, statusKey } from "./tourist-ui";

const TABS = [
  ["all", "All"],
  ["upcoming", "Upcoming"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Every booking of the signed-in tourist (newest 50), filterable like the app's Trip History. */
export function BookingsPage() {
  const bookings = useQuery(api.bookings.mine, {});
  const [tab, setTab] = useState<Tab>("all");
  const rows = (bookings ?? []).filter((b) =>
    tab === "all" ? true : tab === "upcoming" ? ACTIVE.has(b.status) : tab === "completed" ? b.status === "completed" : b.status === "cancelled" || b.status === "no_show",
  );

  return (
    <div className="mx-auto max-w-4xl">
      <PageTitle title="My bookings" />
      <div role="tablist" aria-label="Filter bookings" className="mb-6 flex flex-wrap gap-2">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`min-h-11 rounded-full border px-5 text-sm font-semibold ${tab === value ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary/40"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {bookings === undefined ? (
        <p className="text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <div className={`${card} text-center`}>
          <p className="font-semibold text-ink">No bookings here yet</p>
          <p className="mt-1 text-sm text-muted">
            <Link href="/dashboard/book" className="font-semibold text-primary">Book a ride</Link> or <Link href="/dashboard/tours" className="font-semibold text-primary">a tour</Link>.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((b) => (
            <li key={b._id}>
              <Link href={`/dashboard/bookings/${b._id}`} className={`${card} flex flex-wrap items-center gap-4 p-5 transition hover:ring-1 hover:ring-primary/30`}>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft">
                  {b.kind === "tour" ? <MapIcon size={22} className="text-primary" aria-hidden /> : <Car size={22} className="text-primary" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-ink">{b.destinationName}</span>
                  <span className="block text-xs text-muted">
                    {b.pickup} · {manilaDateTime(b.pickupAt ?? b._creationTime)}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-bold text-ink">{pesoExact(b.quote.fare)}</span>
                  <StatusPill status={statusKey(b)} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
