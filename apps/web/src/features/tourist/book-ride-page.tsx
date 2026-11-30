"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { ArrowRight, CircleDot, MapPin } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";

import { TENANT } from "@/features/site/site-parts";
import { errorText } from "@/lib/errors";

import { PickupSchedule, usePickupSchedule } from "./pickup-schedule";
import { RidePlacePicker } from "./ride-place-picker";
import { button, card, ErrorNote, FareBreakdown, PageTitle } from "./tourist-ui";

const RidePlaceMap = dynamic(() => import("./ride-place-map").then((module) => module.RidePlaceMap), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Loading map...</p>,
});

export function BookRidePage() {
  const router = useRouter();
  const params = useSearchParams();
  const [fromId, setFrom] = useState(params.get("from") ?? "terminal");
  const [toId, setTo] = useState(params.get("to") ?? "");
  const [activePicker, setActivePicker] = useState<"pickup" | "dropoff">("dropoff");
  const [showMap, setShowMap] = useState(false);
  const schedule = usePickupSchedule();
  const { pickupAt, validTime, onDate } = schedule;
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const selectPickup = useCallback((id: string) => { setFrom(id); setError(null); }, []);
  const selectDropoff = useCallback((id: string) => { setTo(id); setError(null); }, []);

  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug: TENANT });
  const from = places?.find((place) => place.id === fromId);
  const to = places?.find((place) => place.id === toId);
  const validRoute = from && to && from.id !== to.id;
  const quote = useQuery(api.catalog.oneWayRideQuote, validRoute && validTime ? { tenantSlug: TENANT, onDate, from: from.id, to: to.id } : "skip");
  const createRide = useMutation(api.bookings.createRide);

  async function book() {
    if (!validRoute || !quote || inFlight.current) return;
    if (pickupAt !== null && pickupAt <= Date.now()) {
      setError("Choose a pickup time that is still in the future.");
      return;
    }
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const bookingId = await createRide({
        pickup: from.name,
        pickupPlace: from.id,
        destinationSlug: to.id,
        pickupAt,
        expectedQuote: { fareTableVersion: quote.fareTableVersion, settingsVersion: quote.settingsVersion },
      });
      router.push(`/dashboard/checkout/${bookingId}`);
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="min-w-0">
      <PageTitle title="Book a ride" actions={<Link href="/dashboard/tours" className={button.outline}>Browse tours &amp; arkila</Link>}>
        Search for your pickup and drop-off in Bolinao to see the fare before you book.
      </PageTitle>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className={`${card} space-y-5`} aria-labelledby="trip-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="trip-heading" className="text-xl font-extrabold text-ink">Where are you going?</h2>
            <button type="button" className={button.outline} aria-expanded={showMap} aria-controls="ride-map-panel"
              onClick={() => setShowMap((visible) => !visible)}>
              <MapPin size={16} aria-hidden /> {showMap ? "Hide map" : "Browse map"}
            </button>
          </div>
          {places ? (
            <fieldset disabled={submitting} className="space-y-5">
              <legend className="sr-only">Pickup, drop-off, and time</legend>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-4 rounded-3xl bg-cream p-3 sm:p-4">
                <div className="relative flex flex-col items-center pt-2" aria-hidden="true">
                  <CircleDot size={17} className="text-primary" />
                  <span className="mt-1 flex-1 border-l border-dashed border-primary/35" />
                </div>
                <RidePlacePicker label="Pickup" active={!showMap && activePicker === "pickup"} places={places} selected={from} onSelect={selectPickup} onSearch={() => { setActivePicker("pickup"); setShowMap(false); }} />
                <MapPin size={17} className="mt-2 text-primary" aria-hidden />
                <RidePlacePicker label="Drop-off" active={!showMap && activePicker === "dropoff"} places={places} selected={to} onSelect={selectDropoff} onSearch={() => { setActivePicker("dropoff"); setShowMap(false); }} />
              </div>
              <PickupSchedule schedule={schedule} onChange={() => setError(null)} />
            </fieldset>
          ) : <p role="status" className="text-sm text-muted">Loading places...</p>}
        </section>

        <section className={`${card} space-y-4 xl:sticky xl:top-8`} aria-labelledby="fare-heading">
          <h2 id="fare-heading" className="text-xl font-extrabold text-ink">Your fare</h2>
          <div aria-live="polite" className="space-y-4">
            {from && to && (
              <div className="space-y-2 rounded-2xl bg-cream p-4 text-sm font-bold text-ink">
                <p className="flex items-center gap-2 break-words"><CircleDot size={16} className="shrink-0 text-primary" aria-hidden /> {from.name}</p>
                <p className="flex items-center gap-2 break-words"><MapPin size={16} className="shrink-0 text-primary" aria-hidden /> {to.name}</p>
              </div>
            )}
            {quote ? (
              <FareBreakdown fare={quote.fare} bookingFee={quote.bookingFee} total={quote.total} />
            ) : (
              <p className="text-sm text-muted">
                {!from || !to ? "Select both places to see the fare." : !validRoute ? "Choose a different drop-off." :
                  !validTime ? "Choose a valid pickup time to see the fare." : quote === undefined ? "Checking the fare..." : "This route has no approved fare for the selected date and is unavailable for online booking."}
              </p>
            )}
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="button" disabled={!quote || submitting} onClick={() => void book()} className={`${button.primary} w-full`}>
            {submitting ? "Creating booking..." : "Continue to checkout"} <ArrowRight size={16} aria-hidden />
          </button>
        </section>
      </div>

      <section hidden={!showMap} className={`${card} mx-auto mt-5 w-full max-w-[min(56rem,85svh)] space-y-3`} aria-labelledby="ride-map-heading">
        <h2 id="ride-map-heading" className="text-xl font-extrabold text-ink">Bolinao map</h2>
        <div id="ride-map-panel" hidden={!showMap} className="space-y-2">
          {showMap && <RidePlaceMap pickup={from?.id} dropoff={to?.id} onPickup={selectPickup} onDropoff={selectDropoff} disabled={submitting} />}
        </div>
      </section>
    </div>
  );
}
