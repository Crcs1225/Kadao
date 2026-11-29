"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { CircleDot } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { TENANT } from "@/features/site/site-parts";
import { errorText } from "@/lib/errors";
import { manilaAt, manilaDate, manilaToday, pesoExact } from "@/lib/format";

import { button, card, ErrorNote, FareBreakdown, input, PageTitle } from "./tourist-ui";

const DEFAULT_PICKUP = "Poblacion TODA Terminal";

/** Book a TODA ride: pickup (free text), destination from the fare table, now or tomorrow 9:00. Same rules as the app. */
export function BookRidePage() {
  const router = useRouter();
  const preselected = useSearchParams().get("to");
  const [pickup, setPickup] = useState(DEFAULT_PICKUP);
  const [to, setTo] = useState<string | null>(preselected);
  const [when, setWhen] = useState<"now" | "tomorrow">("now");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const pickupAt = when === "now" ? null : manilaAt(1, 9);
  // Quote with the fare table and settings in force on the pickup day (what the server will charge).
  const pickupDay = pickupAt === null ? manilaToday() : manilaDate(pickupAt);
  const catalog = useQuery(api.catalog.destinations, { tenantSlug: TENANT, onDate: pickupDay });
  const validTo = to && catalog?.destinations.some((d) => d.slug === to) ? to : null;
  const quote = useQuery(api.catalog.rideQuote, validTo ? { tenantSlug: TENANT, onDate: pickupDay, destinationSlug: validTo } : "skip");
  const createRide = useMutation(api.bookings.createRide);

  async function book() {
    if (!validTo || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const bookingId = await createRide({ destinationSlug: validTo, pickup, pickupAt });
      router.push(`/dashboard/checkout/${bookingId}`);
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageTitle title="Book a ride">The next TODA driver in the terminal line takes your ride. You see the official fare before you book.</PageTitle>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className={card}>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted">Pickup</span>
              <span className="relative block">
                <CircleDot size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-primary" aria-hidden />
                <input className={`${input} pl-11`} value={pickup} maxLength={120} onChange={(e) => setPickup(e.target.value)} />
              </span>
            </label>
            <fieldset className="mt-5">
              <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Pickup time</legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["now", "Now"],
                    ["tomorrow", "Tomorrow 9:00 AM"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold ${when === value ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                    <input type="radio" name="when" value={value} checked={when === value} onChange={() => setWhen(value)} className="sr-only" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          </section>

          <section className={card}>
            <h2 className="mb-4 text-xs font-bold uppercase tracking-widest text-muted">Destination · TODA fare table v{catalog?.fareTableVersion ?? "–"}</h2>
            {!catalog ? (
              <p className="text-sm text-muted">Loading destinations…</p>
            ) : (
              <div role="radiogroup" aria-label="Destination" className="grid gap-2 sm:grid-cols-2">
                {catalog.destinations.map((d) => (
                  <button
                    key={d.slug}
                    type="button"
                    role="radio"
                    aria-checked={validTo === d.slug}
                    onClick={() => setTo(d.slug)}
                    className={`flex min-h-14 items-center justify-between rounded-2xl border px-4 text-left ${validTo === d.slug ? "border-primary bg-primary-soft" : "border-line bg-white hover:border-primary/40"}`}
                  >
                    <span className="font-semibold text-ink">{d.name}</span>
                    <span className="font-bold text-primary">{pesoExact(d.fare)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="lg:col-span-2">
          <section className={`${card} lg:sticky lg:top-8`}>
            <h2 className="mb-3 text-lg font-bold text-ink">Your ride</h2>
            {quote ? (
              <FareBreakdown fare={quote.fare} bookingFee={quote.bookingFee} total={quote.total} />
            ) : (
              <p className="text-sm text-muted">Choose a destination to see the fare.</p>
            )}
            {error ? <div className="mt-4"><ErrorNote>{error}</ErrorNote></div> : null}
            <button type="button" disabled={!quote || submitting || !pickup.trim()} onClick={() => void book()} className={`${button.primary} mt-5 w-full`}>
              {submitting ? "Booking…" : quote ? `Book now · pay ${pesoExact(quote.bookingFee)} fee` : "Choose a destination"}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
