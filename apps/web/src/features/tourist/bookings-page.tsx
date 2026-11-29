"use client";

import { api } from "@kadao/backend/api";
import { usePaginatedQuery } from "convex/react";
import { ArrowUpRight, Car, Map as MapIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { manilaDateTime, pesoExact } from "@/lib/format";

import { button, card, input, LoadOlder, PageTitle, StatusPill, statusKey } from "./tourist-ui";

const TABS = [
  ["all", "All"],
  ["upcoming", "Upcoming"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Booking history for the signed-in tourist. */
export function BookingsPage() {
  const [tab, setTab] = useState<Tab>("all");
  const [kind, setKind] = useState<"all" | "ride" | "tour">("all");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.bookings.history, { status: tab, kind }, { initialNumItems: 12 });

  return (
    <div className="min-w-0">
      <PageTitle title="My bookings" actions={<Link href="/dashboard/book" className={button.primary}>Book a ride <ArrowUpRight size={16} aria-hidden /></Link>}>
        Find your trip details, payment status, and receipts.
      </PageTitle>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div role="group" aria-label="Filter bookings" className="flex flex-wrap gap-2">
          {TABS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
              className={`min-h-11 rounded-full border px-5 text-sm font-semibold ${tab === value ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-primary/40"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          <span className="sr-only">Trip type</span>
          <select className={input} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            <option value="all">All trip types</option>
            <option value="ride">Rides</option>
            <option value="tour">Tours</option>
          </select>
        </label>
      </div>

      {status === "LoadingFirstPage" ? (
        <p className="text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <div className={`${card} text-center`}>
          <p className="font-semibold text-ink">{status === "Exhausted" ? "No bookings match these filters" : "No matches in this batch"}</p>
          {status === "Exhausted" && <p className="mt-1 text-sm text-muted">
            <Link href="/dashboard/book" className="font-semibold text-primary">Book a ride</Link> or <Link href="/dashboard/tours" className="font-semibold text-primary">a tour</Link>.
          </p>}
        </div>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {rows.map((b) => (
            <li key={b._id}>
              <Link href={`/dashboard/bookings/${b._id}`} className={`${card} grid h-full grid-cols-[auto_minmax(0,1fr)] items-start gap-3 p-4 transition hover:border-primary/40 sm:p-5`}>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft">
                  {b.kind === "tour" ? <MapIcon size={22} className="text-primary" aria-hidden /> : <Car size={22} className="text-primary" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-bold text-ink">{b.destinationName}</span>
                  <span className="block text-xs text-muted">
                    {b.pickup} · {manilaDateTime(b.pickupAt ?? b._creationTime)}
                  </span>
                </span>
                <span className="col-start-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="block font-bold text-ink">{pesoExact(b.quote.fare)}</span>
                  <StatusPill status={statusKey(b)} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(12)} label="Load older bookings" />
    </div>
  );
}
