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
import { manilaAt, manilaDate, manilaToday } from "@/lib/format";

import { button, card, ErrorNote, FareBreakdown, input, PageTitle } from "./tourist-ui";

const RidePlaceMap = dynamic(() => import("./ride-place-map").then((module) => module.RidePlaceMap), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Loading map...</p>,
});

type Place = { id: string; name: string };

export function BookRidePage() {
  const router = useRouter();
  const params = useSearchParams();
  const [fromId, setFrom] = useState(params.get("from") ?? "terminal");
  const [toId, setTo] = useState(params.get("to") ?? "");
  const [showMap, setShowMap] = useState(false);
  const [when, setWhen] = useState("now");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const selectPickup = useCallback((id: string) => { setFrom(id); setError(null); }, []);
  const selectDropoff = useCallback((id: string) => { setTo(id); setError(null); }, []);

  const pickupAt = when === "now" ? null : manilaAt(1, 9);
  const onDate = pickupAt === null ? manilaToday() : manilaDate(pickupAt);
  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug: TENANT });
  const from = places?.find((place) => place.id === fromId);
  const to = places?.find((place) => place.id === toId);
  const validRoute = from && to && from.id !== to.id;
  const quote = useQuery(api.catalog.oneWayRideQuote, validRoute ? { tenantSlug: TENANT, onDate, from: from.id, to: to.id } : "skip");
  const createRide = useMutation(api.bookings.createRide);

  async function book() {
    if (!validRoute || !quote || inFlight.current) return;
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
      <PageTitle title="Book a one-way ride" actions={<Link href="/dashboard/tours" className={button.outline}>Browse tours &amp; arkila</Link>}>
        Choose a pickup and drop-off in Bolinao. Kadao assigns a driver through the TODA queue.
      </PageTitle>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className={`${card} space-y-5`} aria-labelledby="trip-heading">
          <h2 id="trip-heading" className="text-xl font-extrabold text-ink">Trip details</h2>
          {places ? (
            <fieldset disabled={submitting} className="space-y-5">
              <legend className="sr-only">Pickup, drop-off, and time</legend>
              <PlacePicker label="Pickup" places={places} selected={from} onSelect={selectPickup} />
              <PlacePicker label="Drop-off" places={places} selected={to} onSelect={selectDropoff} />
              <label className="grid gap-2 text-sm font-bold text-ink">
                Pickup time
                <select className={input} value={when} onChange={(event) => { setWhen(event.target.value); setError(null); }}>
                  <option value="now">Now</option>
                  <option value="tomorrow">Tomorrow at 9:00 AM</option>
                </select>
              </label>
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
                  quote === undefined ? "Checking the fare..." : "This route has no approved fare for the selected date and is unavailable for online booking."}
              </p>
            )}
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="button" disabled={!quote || submitting} onClick={() => void book()} className={`${button.primary} w-full`}>
            {submitting ? "Creating booking..." : "Continue to checkout"} <ArrowRight size={16} aria-hidden />
          </button>
        </section>
      </div>

      <section className={`${card} mt-6 space-y-3`} aria-labelledby="ride-map-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ride-map-heading" className="text-xl font-extrabold text-ink">Bolinao map</h2>
          <button type="button" className={button.outline} aria-expanded={showMap} aria-controls="ride-map-panel"
            onClick={() => setShowMap((visible) => !visible)}>
            <MapPin size={16} aria-hidden /> {showMap ? "Hide map" : "Show map"}
          </button>
        </div>
        <div id="ride-map-panel" hidden={!showMap} className="space-y-2">
          {showMap && <RidePlaceMap pickup={from?.id} dropoff={to?.id} onPickup={selectPickup} onDropoff={selectDropoff} disabled={submitting} />}
        </div>
      </section>
    </div>
  );
}

function PlacePicker({ label, places, selected, onSelect }: {
  label: string;
  places: Place[];
  selected?: Place;
  onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const results = places.filter((place) => place.name.toLowerCase().includes(term)).slice(0, term ? 10 : 7);
  return (
    <div className="space-y-2">
      <label className="grid gap-2 text-sm font-bold text-ink">
        {label}
        <input type="search" className={input} value={selected?.name ?? search} placeholder="Search markets, landmarks, or resorts"
          onChange={(event) => { setSearch(event.target.value); onSelect(""); }} />
      </label>
      {!selected && (results.length ? (
        <ul aria-label={`${label} suggestions`} className="max-h-52 divide-y divide-line overflow-y-auto rounded-2xl border border-line bg-white">
          {results.map((place) => (
            <li key={place.id}>
              <button type="button" className="min-h-11 w-full px-4 py-2 text-left text-sm font-semibold text-ink hover:bg-primary-soft"
                onClick={() => { setSearch(""); onSelect(place.id); }}>
                {place.name}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No matching places.</p>)}
    </div>
  );
}
