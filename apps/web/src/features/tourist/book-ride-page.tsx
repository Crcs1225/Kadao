"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ArrowLeftRight, ArrowRight, CarFront, CircleDot, MapPin } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";

import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@/lib/keyed-mutation";
import { pesoExact } from "@/lib/format";

import { PickupSchedule, usePickupSchedule } from "./pickup-schedule";
import { RidePlacePicker } from "./ride-place-picker";
import { button, card, ErrorNote, FareBreakdown, input, PageTitle } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";

const RidePlaceMap = dynamic(() => import("./ride-place-map").then((module) => module.RidePlaceMap), {
  ssr: false,
  loading: () => <Loading label="Loading map…" />,
});

export function BookRidePage() {
  const tenantSlug = useCatalogTenant();
  const router = useRouter();
  const params = useSearchParams();
  const [fromId, setFrom] = useState(params.get("from") ?? "terminal");
  const [toId, setTo] = useState(params.get("to") ?? "");
  const [activePicker, setActivePicker] = useState<"pickup" | "dropoff">("dropoff");
  const [showMap, setShowMap] = useState(false);
  const schedule = usePickupSchedule();
  const { pickupAt, validTime, onDate } = schedule;
  const [tripType, setTripType] = useState<"one_way" | "two_way">(params.get("trip") === "two_way" ? "two_way" : "one_way");
  const [returnTime, setReturnTime] = useState("16:00");
  // The page's own "now", captured once (React renders must not read the clock).
  const [openedAt] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const selectPickup = useCallback((id: string) => { setFrom(id); setError(null); }, []);
  const selectDropoff = useCallback((id: string) => { setTo(id); setError(null); }, []);

  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug });
  const from = places?.find((place) => place.id === fromId);
  const to = places?.find((place) => place.id === toId);
  const validRoute = from && to && from.id !== to.id;
  const quote = useQuery(api.catalog.oneWayRideQuote, validRoute && validTime ? { tenantSlug, onDate, from: from.id, to: to.id } : "skip");
  const twoWay = tripType === "two_way";
  const backQuote = useQuery(api.catalog.returnRideQuote, validRoute && validTime && twoWay ? { tenantSlug, onDate, from: from.id, to: to.id } : "skip");
  // The way back is on the same Manila day as the pickup, at least 30 minutes later.
  const returnAt = twoWay && /^\d{2}:\d{2}$/.test(returnTime) ? Date.parse(`${onDate}T${returnTime}:00+08:00`) : null;
  const returnTooEarly = returnAt !== null && returnAt < (pickupAt ?? openedAt) + 30 * 60 * 1000;
  const ready = !!quote && (!twoWay || (!!backQuote && returnAt !== null && !returnTooEarly));
  const createRide = useKeyedMutation(api.bookings.createRide);

  async function book() {
    if (!validRoute || !ready || inFlight.current) return;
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
        returnAt: twoWay ? returnAt : null,
        expectedQuote: { fareTableVersion: quote!.fareTableVersion, settingsVersion: quote!.settingsVersion },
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
      <PageTitle title={twoWay ? "Book a two-way ride" : "Book a one-way ride"} actions={<Link href="/dashboard/tours" className={button.outline}>Browse tours &amp; arkila</Link>}>
        Choose a pickup and drop-off in Bolinao. Kadao assigns a driver through the TODA queue.{twoWay ? " The way back is its own ride, picked up at your return time." : ""}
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
              <div role="group" aria-label="Trip type" className="grid grid-cols-2 gap-2">
                {([["one_way", "One-way"], ["two_way", "Two-way (go and come back)"]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={tripType === value} onClick={() => { setTripType(value); setError(null); }}
                    className={`min-h-11 rounded-2xl border px-3 text-sm font-bold ${tripType === value ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold text-ink">Pickup and drop-off</p>
                <button type="button" className={button.outline} disabled={!from || !to} onClick={() => {
                  if (!from || !to) return;
                  selectPickup(to.id);
                  selectDropoff(from.id);
                }}><ArrowLeftRight size={15} aria-hidden /> Swap stops</button>
              </div>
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
              {twoWay ? (
                <label className="grid gap-2 text-sm font-bold text-ink">
                  Pickup time for the way back {to ? `(from ${to.name})` : ""}
                  <input type="time" className={input} value={returnTime} onChange={(event) => { setReturnTime(event.target.value); setError(null); }} />
                  {returnTooEarly ? <span className="text-xs font-semibold text-danger">Pick a time at least 30 minutes after the first pickup, the same day.</span> : null}
                </label>
              ) : null}
            </fieldset>
          ) : <Loading label="Loading places…" />}
        </section>

        <section className={`${card} space-y-4 xl:sticky xl:top-8`} aria-labelledby="fare-heading">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><CarFront size={21} aria-hidden /></span>
            <div>
              <h2 id="fare-heading" className="text-xl font-extrabold text-ink">Booking results</h2>
              {quote && <p className="text-xs font-semibold text-muted">{twoWay ? "Two-way TODA ride" : "One-way TODA ride"} · Queue assigned</p>}
            </div>
          </div>
          <div aria-live="polite" className="space-y-4">
            {from && to && (
              <div className="space-y-2 rounded-2xl bg-cream p-4 text-sm font-bold text-ink">
                <p className="flex items-center gap-2 break-words"><CircleDot size={16} className="shrink-0 text-primary" aria-hidden /> {from.name}</p>
                <p className="flex items-center gap-2 break-words"><MapPin size={16} className="shrink-0 text-primary" aria-hidden /> {to.name}</p>
              </div>
            )}
            {quote ? (
              <>
                {twoWay ? <p className="text-xs font-bold uppercase tracking-wider text-muted">Going</p> : null}
                <FareBreakdown fare={quote.fare} bookingFee={quote.bookingFee} total={quote.total} />
                {twoWay && backQuote ? (
                  <>
                    <p className="text-xs font-bold uppercase tracking-wider text-muted">Coming back at {returnTime}</p>
                    <FareBreakdown fare={backQuote.fare} bookingFee={backQuote.bookingFee} total={backQuote.total} />
                    <p className="rounded-2xl bg-primary-soft p-3 text-sm font-semibold text-ink">
                      Pay online now: {pesoExact(quote.bookingFee + backQuote.bookingFee)} in booking fees. Each fare is paid in cash to that ride&apos;s driver.
                    </p>
                  </>
                ) : twoWay ? <p className="text-sm text-muted">{backQuote === null ? "The way back has no approved fare: book it as a one-way ride later." : "Checking the fare for the way back..."}</p> : null}
              </>
            ) : (
              <p className="text-sm text-muted">
                {!from || !to ? "Select both places to see the fare." : !validRoute ? "Choose a different drop-off." :
                  !validTime ? "Choose a valid pickup time to see the fare." : quote === undefined ? "Checking the fare..." : "This route has no approved fare for the selected date and is unavailable for online booking."}
              </p>
            )}
          </div>
          {quote && <p className="text-xs text-muted">Kadao offers your ride to the next eligible driver in the TODA queue. Their name and vehicle appear after they accept.</p>}
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="button" disabled={!ready || submitting} onClick={() => void book()} className={`${button.primary} w-full`}>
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
