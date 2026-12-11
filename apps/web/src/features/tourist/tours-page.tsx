"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Map, MapPin, Timer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { errorText } from "@/lib/errors";
import { pesoExact } from "@/lib/format";
import { HeartButton } from "@/features/favorites/heart-button";

import { PickupSchedule, usePickupSchedule } from "./pickup-schedule";
import { RidePlacePicker } from "./ride-place-picker";
import { TourItinerary } from "./tour-itinerary";
import { ToursTabs } from "./tours-tabs";
import { card, ErrorNote, FareBreakdown, PageTitle } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

function fitsBeforeCutoff(date: string, cutoff: string, durationHours: number, pickupAt: number | null, now = Date.now()) {
  return (pickupAt ?? now) + durationHours * 3_600_000 <= Date.parse(`${date}T${cutoff}:00+08:00`);
}

/** Book a tour package. The package price is cash to the driver; the service fee is paid online. */
export function ToursPage() {
  const tenantSlug = useCatalogTenant();
  const router = useRouter();
  const preselected = useSearchParams().get("tour");
  const [tourId, setTourId] = useState<string | null>(preselected);
  const [pickupId, setPickupId] = useState("terminal");
  const [customPickup, setCustomPickup] = useState(false);
  const [pickupAddress, setPickupAddress] = useState("");
  const schedule = usePickupSchedule();
  const { pickupAt, validTime, onDate, today } = schedule;
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const tours = useQuery(api.catalog.tours, { tenantSlug, onDate: validTime ? onDate : today });
  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug });
  const pickup = places?.find((place) => place.id === pickupId);
  const pickupName = customPickup ? pickupAddress.trim() : pickup?.name;
  const book = useMutation(api.tours.book);
  const selected = tours?.find((t) => t._id === tourId) ?? null;
  const runsPastCutoff = selected && validTime && !fitsBeforeCutoff(onDate, selected.cutoffTime, selected.durationHours, pickupAt);

  async function submit() {
    if (!selected || !pickupName || !validTime || inFlight.current) return;
    if (pickupAt !== null && pickupAt <= Date.now()) {
      setError("Choose a pickup time that is still in the future.");
      return;
    }
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const bookingId = await book({ tourId: selected._id as Id<"tours">, pickup: pickupName, pickupAt });
      router.push(`/dashboard/checkout/${bookingId}`);
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="min-w-0">
      <PageTitle title="Tours">Hire a tricycle for a tour package, or book an LGU-certified local guide.</PageTitle>
      <ToursTabs />

      <div className="grid items-start gap-6 xl:grid-cols-5">
        <section aria-labelledby="tour-packages" className="min-w-0 space-y-4 xl:col-span-3">
          <h2 id="tour-packages" className="flex items-center gap-2 text-xl font-extrabold"><Map size={20} className="text-primary" aria-hidden /> Available packages</h2>
          {tours === undefined ? (
            <Loading label="Loading tours…" />
          ) : (
            tours.length === 0 ? <p className={card}>No packages are available for this pickup date.</p> : tours.map((t) => (
              <div key={t._id} className="relative">
              <HeartButton kind="tour" targetId={t._id} name={t.name} className="absolute top-3 right-3 z-10" />
              <button
                type="button"
                aria-pressed={selected?._id === t._id}
                onClick={() => { setTourId(t._id); setError(null); }}
                className={`${card} block w-full text-left transition ${selected?._id === t._id ? "ring-2 ring-primary" : "hover:ring-1 hover:ring-primary/30"}`}
 >
                <span className="flex flex-wrap items-center gap-2">
                  {t.tag ? <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{t.tag}</span> : null}
                  <span className="flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-bold text-muted">
                    <Timer size={12} aria-hidden /> {t.durationHours} hours · back by {t.cutoffTime}
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-bold text-muted">
                    <MapPin size={12} aria-hidden /> {t.stops.length} {t.stops.length === 1 ? "stop" : "stops"}
                  </span>
                </span>
                <span className="mt-3 block text-xl font-bold text-ink">{t.name}</span>
                <span className="mt-1 block text-sm text-muted">{t.stopNames.join(" / ")}</span>
                <span className="mt-3 block font-bold text-primary">{pesoExact(t.price + t.serviceFee)} total</span>
              </button>
              </div>
            ))
          )}
          {selected && <TourItinerary key={selected._id} stops={selected.stops} names={selected.stopNames} />}
        </section>

        <aside className="min-w-0 xl:col-span-2">
          <section className={`${card} xl:sticky xl:top-8`}>
            <h2 className="mb-3 text-lg font-bold text-ink">{selected ? selected.name : "Choose a tour"}</h2>
            <fieldset disabled={submitting} className="space-y-4">
              <legend className="sr-only">Tour pickup and schedule</legend>
              {customPickup ? (
                <label className="grid gap-1.5 text-sm font-bold text-ink">
                  Pickup address
                  <Input className="min-h-11 rounded-2xl px-4" maxLength={120} value={pickupAddress}
                    onChange={(event) => { setPickupAddress(event.target.value); setError(null); }} />
                </label>
              ) : places ? <RidePlacePicker label="Pickup" places={places} selected={pickup} active
                onSelect={(id) => { setPickupId(id); setError(null); }} onSearch={() => undefined} /> :
                <Loading label="Loading pickup places…" />}
              <button type="button" className="min-h-10 text-left text-sm font-bold text-ink underline"
                onClick={() => { setCustomPickup((active) => !active); setError(null); }}>
                {customPickup ? "Search Kadao pickup places" : "Enter a different pickup address"}
              </button>
              <PickupSchedule schedule={schedule} onChange={() => setError(null)} />
            </fieldset>
            {selected ? (
              <div className="mt-5">
                {runsPastCutoff && <p role="status" className="mb-3 rounded-xl bg-warning-soft p-3 text-sm text-ink">
                  This start time leaves less than {selected.durationHours} hours before the {selected.cutoffTime} return cutoff.
                  Consider an earlier pickup.
                </p>}
                <FareBreakdown kind="tour" fare={selected.price} bookingFee={selected.serviceFee} total={selected.price + selected.serviceFee} note={false} />
                <p className="mt-2 text-xs text-muted">Extra time: {pesoExact(selected.overtimePerHour)} per started hour after {selected.cutoffTime}, only if you confirm it.</p>
              </div>
            ) : null}
            {error ? <div className="mt-4"><ErrorNote>{error}</ErrorNote></div> : null}
            <Button type="button" disabled={!selected || submitting || !pickupName || !validTime} onClick={() => void submit()} size="lg" className="mt-5 w-full">
              {submitting ? "Booking…" : selected ? `Book tour · pay ${pesoExact(selected.serviceFee)} fee` : "Choose a tour"}
            </Button>
          </section>
        </aside>
      </div>
    </div>
  );
}
