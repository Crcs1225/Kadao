"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Map, Timer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { TENANT } from "@/features/site/site-parts";
import { errorText } from "@/lib/errors";
import { manilaAt, manilaDate, manilaToday, pesoExact } from "@/lib/format";

import { button, card, ErrorNote, FareBreakdown, input, PageTitle } from "./tourist-ui";

/** Book a tour package. The package price is cash to the driver; the service fee is paid online. */
export function ToursPage() {
  const router = useRouter();
  const preselected = useSearchParams().get("tour");
  const [tourId, setTourId] = useState<string | null>(preselected);
  const [pickup, setPickup] = useState("Poblacion TODA Terminal");
  const [when, setWhen] = useState<"now" | "tomorrow">("now");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const pickupAt = when === "now" ? null : manilaAt(1, 9);
  // Fees and cutoff of the settings in force on the pickup day.
  const tours = useQuery(api.catalog.tours, { tenantSlug: TENANT, onDate: pickupAt === null ? manilaToday() : manilaDate(pickupAt) });
  const book = useMutation(api.tours.book);
  const selected = tours?.find((t) => t._id === tourId) ?? null;

  async function submit() {
    if (!selected || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const bookingId = await book({ tourId: selected._id as Id<"tours">, pickup, pickupAt });
      router.push(`/dashboard/checkout/${bookingId}`);
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="min-w-0">
      <PageTitle title="Tours & arkila">One TODA driver takes you around several spots in one trip. Extra time past the cutoff is charged only if you confirm it.</PageTitle>

      <div className="grid items-start gap-6 xl:grid-cols-5">
        <section aria-labelledby="tour-packages" className="min-w-0 space-y-4 xl:col-span-3">
          <h2 id="tour-packages" className="flex items-center gap-2 text-xl font-extrabold"><Map size={20} className="text-primary" aria-hidden /> Available packages</h2>
          {tours === undefined ? (
            <p className="text-muted">Loading tours…</p>
          ) : (
            tours.length === 0 ? <p className={card}>No packages are available for this pickup date.</p> : tours.map((t) => (
              <button
                key={t._id}
                type="button"
                aria-pressed={selected?._id === t._id}
                onClick={() => setTourId(t._id)}
                className={`${card} block w-full text-left transition ${selected?._id === t._id ? "ring-2 ring-primary" : "hover:ring-1 hover:ring-primary/30"}`}
              >
                <span className="flex flex-wrap items-center gap-2">
                  {t.tag ? <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{t.tag}</span> : null}
                  <span className="flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-bold text-muted">
                    <Timer size={12} aria-hidden /> {t.durationHours} hours · back by {t.cutoffTime}
                  </span>
                </span>
                <span className="mt-3 block text-xl font-bold text-ink">{t.name}</span>
                <span className="mt-1 block text-sm text-muted">{t.stopNames.join(" → ")}</span>
                <span className="mt-3 block font-bold text-primary">{pesoExact(t.price)} cash · {pesoExact(t.serviceFee)} online</span>
              </button>
            ))
          )}
        </section>

        <aside className="min-w-0 xl:col-span-2">
          <section className={`${card} xl:sticky xl:top-8`}>
            <h2 className="mb-3 text-lg font-bold text-ink">{selected ? selected.name : "Choose a tour"}</h2>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted">Pickup</span>
              <input className={input} value={pickup} maxLength={120} onChange={(e) => setPickup(e.target.value)} />
            </label>
            <fieldset className="mt-4">
              <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Start</legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["now", "Now"],
                    ["tomorrow", "Tomorrow 9:00 AM"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold ${when === value ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                    <input type="radio" name="tour-when" value={value} checked={when === value} onChange={() => setWhen(value)} className="sr-only" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            {selected ? (
              <div className="mt-5">
                <FareBreakdown kind="tour" fare={selected.price} bookingFee={selected.serviceFee} total={selected.price + selected.serviceFee} note={false} />
                <p className="mt-2 text-xs text-muted">Extra time: {pesoExact(selected.overtimePerHour)} per started hour after {selected.cutoffTime}, only if you confirm it.</p>
              </div>
            ) : null}
            {error ? <div className="mt-4"><ErrorNote>{error}</ErrorNote></div> : null}
            <button type="button" disabled={!selected || submitting || !pickup.trim()} onClick={() => void submit()} className={`${button.primary} mt-5 w-full`}>
              {submitting ? "Booking…" : selected ? `Book tour · pay ${pesoExact(selected.serviceFee)} fee` : "Choose a tour"}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
