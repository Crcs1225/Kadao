"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { TRIP_LABEL, VEHICLE_LABEL, VEHICLE_TYPES, type LandVehicle, type TripType, type VehicleType } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeftRight, ArrowRight, Bike, CarFront, CircleDot, Map as MapIcon, MapPin, ShieldCheck, Ship } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";

import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { manilaDate, manilaToday, pesoExact } from "@/lib/format";

import { RidePlacePicker } from "./ride-place-picker";
import { SavedRides, type SavedRide } from "./saved-rides";
import { card, ErrorNote, FareBreakdown, PageTitle } from "./tourist-ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Loading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const RidePlaceMap = dynamic(() => import("./ride-place-map").then((module) => module.RidePlaceMap), {
  ssr: false,
  loading: () => <Loading label="Loading map…" />,
});

const TRIPS: { value: TripType; hint: string }[] = [
  { value: "one_way", hint: "Pickup to drop-off" },
  { value: "two_way", hint: "There and back, same driver" },
  { value: "half_day", hint: "Driver and vehicle by the hours" },
  { value: "whole_day", hint: "Driver and vehicle all day" },
];
const VEHICLE_ICON = { tricycle: CarFront, motorcycle: Bike, car: CarFront } as const;
const MIN = 60_000;
const manilaClock = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(11, 16);

const at = (date: string, time: string) => (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? Date.parse(`${date}T${time}:00+08:00`) : NaN);

/**
 * Book a private charter (decided 2026-12-07): a tricycle for you only, at Kadao's set price per km
 * (or by the half or whole day), paid online before the ride, booked ahead.
 * While none can be booked (no rates or no driver yet) the trip can still be chosen and saved for a reminder (2026-12-16).
 * `?vehicle=boat`: a boat trip (decided 2026-12-13) to the spot `to` and back, or on the boat route `route`, from its
 * landing at its fixed price; vehicle, trip and places are fixed then.
 */
export function BookRidePage() {
  const tenantSlug = useCatalogTenant();
  const router = useRouter();
  const params = useSearchParams();
  const boat = params.get("vehicle") === "boat";
  const [landVehicle, setVehicle] = useState<LandVehicle>("tricycle");
  const vehicle: VehicleType = boat ? "boat" : landVehicle;
  const [tripChoice, setTrip] = useState<TripType>((TRIPS.find((t) => t.value === params.get("trip"))?.value) ?? "one_way");
  const [fromId, setFrom] = useState(params.get("from") ?? "terminal");
  const [toId, setTo] = useState(params.get("to") ?? "");
  // A suggested route (a former tour package) rides along on a half-day or whole-day ride.
  const routeParam = params.get("route");
  const [date, setDate] = useState(() => manilaToday());
  const [time, setTime] = useState("");
  const [returnTime, setReturnTime] = useState("");
  const [askFor, setAskFor] = useState("");
  const [phone, setPhone] = useState("");
  const [activePicker, setActivePicker] = useState<"pickup" | "dropoff">("dropoff");
  const [showMap, setShowMap] = useState(false);
  // The page's own "now", captured once (React renders must not read the clock).
  const [openedAt] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const selectPickup = useCallback((id: string) => { setFrom(id); setError(null); }, []);
  const selectDropoff = useCallback((id: string) => { setTo(id); setError(null); }, []);

  const rates = useQuery(api.rideRates.current, { tenantSlug });
  // Vehicles with a driver and published prices. For the others the trip is saved and Kadao reminds them later.
  const openVehicles = useQuery(api.rideRequests.available, boat ? "skip" : { tenantSlug });
  const savedRides = useQuery(api.rideRequests.mine, boat ? "skip" : {});
  const looking = vehicle !== "boat" && openVehicles !== undefined && !openVehicles.includes(vehicle);
  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug });
  const routes = useQuery(api.catalog.tours, routeParam ? { tenantSlug } : "skip");
  const boatSpot = useQuery(api.catalog.spot, boat && !routeParam && toId ? { tenantSlug, slug: toId } : "skip");
  const boatRoute = boat && routeParam ? routes?.find((r) => r._id === routeParam) ?? null : null;
  // A boat goes from the landing to the spot and back, or for the route's hours.
  const trip: TripType = boat ? (boatRoute ? boatRoute.trip : "two_way") : tripChoice;
  const boatOffer = boat ? (boatRoute ? boatRoute.boat : boatSpot?.boat) ?? null : null;
  const landFrom = places?.find((place) => place.id === fromId);
  const landTo = places?.find((place) => place.id === toId);
  const from = boat ? (boatOffer ? { id: "boat", name: boatOffer.landing } : undefined) : landFrom;
  const to = boat ? (boatSpot && !boatRoute ? { id: boatSpot.slug, name: boatSpot.name } : undefined) : landTo;
  const needsDropoff = trip === "one_way" || trip === "two_way";
  const validRoute = !!from && (!needsDropoff || (!!to && from.id !== to.id));
  const route = (trip === "half_day" || trip === "whole_day") ? routes?.find((r) => r._id === routeParam) ?? null : null;
  const quote = useQuery(api.rideRates.quote, validRoute && (boat || (openVehicles !== undefined && !looking)) ? {
    tenantSlug, vehicle, tripType: trip, from: from.id, ...(needsDropoff ? { to: to!.id } : {}),
    ...(boat && route ? { route: route._id as Id<"tours"> } : {}),
  } : "skip");
  const priced = quote && !("unavailable" in quote) ? quote : null;
  // Drivers the tourist rode with before: they may ask for one, who is asked first (decided 2026-12-08).
  const pastDrivers = useQuery(api.bookings.pastDrivers, { vehicle });
  const requested = pastDrivers?.find((d) => d.driverId === askFor);

  const card_ = rates?.card;
  const minLead = card_?.minLeadMinutes ?? 120;
  const pickupAt = at(date, time);
  const returnAt = trip === "two_way" ? at(date, returnTime) : NaN;
  const lastDay = card_ ? new Date(openedAt + 8 * 3_600_000 + card_.bookAheadDays * 86_400_000).toISOString().slice(0, 10) : undefined;
  const timeProblem = !time ? "Choose a pickup time."
    : Number.isNaN(pickupAt) ? "Enter a valid pickup date and time."
    : pickupAt < openedAt + minLead * MIN ? `Book at least ${minLead >= 60 ? `${minLead / 60} hour${minLead === 60 ? "" : "s"}` : `${minLead} minutes`} ahead.`
    : trip === "two_way" && (!returnTime || Number.isNaN(returnAt) || returnAt < pickupAt + 30 * MIN) ? "Choose a return time at least 30 minutes after the pickup, the same day."
    : null;
  // The driver calls or texts the tourist (decided 2026-12-08): ask for a mobile number if none is saved.
  const details = useQuery(api.me.details, {});
  const needsPhone = details !== undefined && details !== null && !details.phone;
  const savePhone = useMutation(api.me.setPhone);
  const ready = !!priced && !timeProblem && !(needsPhone && !/^(\+639|09)\d{9}$/.test(phone.replace(/[\s()-]/g, "")));
  const createCharter = useKeyedMutation(api.bookings.createCharter);
  const saveRide = useMutation(api.rideRequests.save);
  const saved = savedRides?.some((r) => r.vehicle === vehicle && r.tripType === trip && r.from === fromId && r.to === (needsDropoff ? toId : null)
    && r.pickupAt === pickupAt && (trip !== "two_way" || r.returnAt === returnAt)) ?? false;

  async function remindMe() {
    if (vehicle === "boat" || !validRoute || timeProblem || !from || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      await saveRide({ vehicle, tripType: trip, from: from.id, ...(needsDropoff && to ? { to: to.id } : {}), pickupAt, ...(trip === "two_way" ? { returnAt } : {}) });
    } catch (e) {
      setError(errorText(e));
    }
    inFlight.current = false;
    setSubmitting(false);
  }

  /** Fills the form from a saved ride. A time that has passed is left empty, to choose again. */
  function fillFrom(ride: SavedRide) {
    const inTime = ride.pickupAt >= Date.now() + minLead * MIN;
    setVehicle(ride.vehicle);
    setTrip(ride.tripType);
    setFrom(ride.from);
    setTo(ride.to ?? "");
    setDate(inTime ? manilaDate(ride.pickupAt) : manilaToday());
    setTime(inTime ? manilaClock(ride.pickupAt) : "");
    setReturnTime(inTime && ride.returnAt ? manilaClock(ride.returnAt) : "");
    setError(null);
  }

  async function book() {
    if (!ready || !priced || !from || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      if (needsPhone) await savePhone({ phone });
      const bookingId = await createCharter({
        vehicle, tripType: trip, from: from.id, ...(needsDropoff && to ? { to: to.id } : {}),
        pickupAt, ...(trip === "two_way" ? { returnAt } : {}),
        ...(requested ? { requestDriverId: requested.driverId } : {}),
        ...(route ? { routeId: route._id as Id<"tours"> } : {}),
        expected: { rateVersion: priced.rateVersion, settingsVersion: priced.settingsVersion, total: priced.total },
      });
      router.push(`/dashboard/checkout/${bookingId}`);
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const terms = priced?.terms;
  // A link to a spot or route that is not (or no longer) marked for boats.
  const noBoat = boat && !boatOffer && (boatSpot !== undefined || routes !== undefined);
  return (
    <div className="min-w-0">
      <PageTitle title={boat ? "Book a boat trip" : "Book a private ride"}>
        {boat ? "A boat for your group only, at a fixed price. Pay online before the trip." : <>A driver and vehicle for you only, at Kadao&apos;s set price. Pay online before the ride; your driver takes no other passengers on the way.</>}
      </PageTitle>
      {noBoat ? <div className="mb-5"><ErrorNote>Boat trips are not offered here. Choose a spot or route marked for boats.</ErrorNote></div> : null}
      {route ? (
        <section aria-label="Suggested route" className="mb-5 rounded-card bg-primary-soft p-4 text-sm text-ink">
          <p className="flex items-center gap-2 font-bold"><MapIcon size={16} className="text-primary" aria-hidden /> Suggested route: {route.name}</p>
          <p className="mt-1">{route.stopNames.join(" → ")}</p>
          <p className="mt-1 text-muted">{boat ? "Your boat operator gets these stops." : `Your driver gets these stops. You can change them with the driver on the day, within your ${TRIP_LABEL[trip].toLowerCase()} hours.`}</p>
        </section>
      ) : null}
      {savedRides ? <SavedRides rides={savedRides} open={openVehicles ?? []} onBook={fillFrom} /> : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className={`${card} space-y-5`} aria-labelledby="trip-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="trip-heading" className="text-xl font-extrabold text-ink">{boat ? "Your boat trip" : "Your ride"}</h2>
            {needsDropoff && !boat ? (
              <Button type="button" variant="outline" size="lg" aria-expanded={showMap} aria-controls="ride-map-panel" onClick={() => setShowMap((visible) => !visible)}>
                <MapPin size={16} aria-hidden /> {showMap ? "Hide map" : "Browse map"}
              </Button>
            ) : null}
          </div>
          {places && rates !== undefined ? (
            <fieldset disabled={submitting} className="space-y-5">
              <legend className="sr-only">Vehicle, trip, places and time</legend>
              {boat ? (
                <div className="space-y-2 rounded-3xl bg-cream p-4 text-sm text-ink">
                  <p className="flex items-center gap-2"><CircleDot size={16} className="shrink-0 text-primary" aria-hidden /> <span><span className="block text-xs font-semibold text-muted">Boat leaves from</span><span className="font-bold">{from?.name ?? "…"}</span></span></p>
                  {to ? <p className="flex items-center gap-2"><MapPin size={16} className="shrink-0 text-primary" aria-hidden /> <span><span className="block text-xs font-semibold text-muted">To and back</span><span className="font-bold">{to.name}</span></span></p> : null}
                  <p className="text-xs text-muted">Get to the landing on your own, or book a ride to it. The boat is for your group only.</p>
                </div>
              ) : <>
              <div>
                <p className="mb-2 text-sm font-bold text-ink">Vehicle</p>
                <div role="radiogroup" aria-label="Vehicle" className="grid grid-cols-3 gap-2">
                  {VEHICLE_TYPES.filter((type) => card_?.vehicles[type].enabled ?? type === "tricycle").map((type) => {
                    const Icon = VEHICLE_ICON[type];
                    return (
                      <button key={type} type="button" role="radio" aria-checked={vehicle === type} onClick={() => { setVehicle(type); setError(null); }}
                        className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border px-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60 ${vehicle === type ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                        <Icon size={18} aria-hidden />
                        {VEHICLE_LABEL[type]}
                        {card_ ? <span className="text-[11px] font-semibold text-muted">Up to {card_.vehicles[type].seats} seats</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-bold text-ink">Trip</p>
                <div role="radiogroup" aria-label="Trip type" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {TRIPS.map(({ value, hint }) => (
                    <button key={value} type="button" role="radio" aria-checked={trip === value} onClick={() => { setTrip(value); setError(null); }}
                      className={`min-h-16 rounded-2xl border px-3 py-2 text-left text-sm font-bold ${trip === value ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                      {TRIP_LABEL[value]}
                      <span className="block text-[11px] font-semibold text-muted">{hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-bold text-ink">{needsDropoff ? "Pickup and drop-off" : "Pickup"}</p>
                  {needsDropoff ? (
                    <Button type="button" variant="outline" size="lg" disabled={!from || !to} onClick={() => { if (from && to) { selectPickup(to.id); selectDropoff(from.id); } }}>
                      <ArrowLeftRight size={15} aria-hidden /> Swap
                    </Button>
                  ) : null}
                </div>
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-4 rounded-3xl bg-cream p-3 sm:p-4">
                  <CircleDot size={17} className="mt-2 text-primary" aria-hidden />
                  <RidePlacePicker label="Pickup" active={!showMap && activePicker === "pickup"} places={places} selected={landFrom} onSelect={selectPickup} onSearch={() => { setActivePicker("pickup"); setShowMap(false); }} />
                  {needsDropoff ? (
                    <>
                      <MapPin size={17} className="mt-2 text-primary" aria-hidden />
                      <RidePlacePicker label="Drop-off" active={!showMap && activePicker === "dropoff"} places={places} selected={landTo} onSelect={selectDropoff} onSearch={() => { setActivePicker("dropoff"); setShowMap(false); }} />
                    </>
                  ) : null}
                </div>
              </div>
              </>}
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
                  Date
                  <DatePicker className="min-h-11 rounded-2xl px-4" value={date} min={manilaToday()} max={lastDay} onChange={(day) => { setDate(day); setError(null); }} />
                </label>
                <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
                  Pickup time
                  <Input type="time" className="min-h-11 rounded-2xl px-4" value={time} onChange={(e) => { setTime(e.target.value); setError(null); }} />
                </label>
                {trip === "two_way" ? (
                  <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
                    Way back at
                    <Input type="time" className="min-h-11 rounded-2xl px-4" value={returnTime} onChange={(e) => { setReturnTime(e.target.value); setError(null); }} />
                  </label>
                ) : null}
              </div>
              {!looking && pastDrivers && pastDrivers.length > 0 ? (
                <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
                  Driver
                  <Select value={(requested ? askFor : "") || "none"} onValueChange={(v) => setAskFor(v === "none" ? "" : v)}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Any available driver</SelectItem>
                    {pastDrivers.map((d) => (
                      <SelectItem key={d.driverId} value={d.driverId}>{d.name}, your driver on {new Date(d.lastRideAt).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" })}</SelectItem>
                    ))}
                  </SelectContent></Select>
                  <span className="text-xs font-semibold text-muted">{requested ? `${requested.name} is asked first. If they can't make it, the next available driver takes your ride.` : "You can ask for a driver you rode with before."}</span>
                </label>
              ) : null}
              {needsPhone && !looking ? (
                <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
                  Your mobile number
                  <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="09XX XXX XXXX" className="min-h-11 rounded-2xl px-4" value={phone} onChange={(e) => { setPhone(e.target.value); setError(null); }} />
                  <span className="text-xs font-semibold text-muted">Your driver calls or texts you on it. It is shown to them only while your ride is on.</span>
                </label>
              ) : null}
              <p className="text-sm text-muted">Manila time. Book at least {minLead >= 60 ? `${minLead / 60} hour${minLead === 60 ? "" : "s"}` : `${minLead} minutes`} ahead{card_ ? `, up to ${card_.bookAheadDays} days` : ""}.{looking ? "" : " We find your driver as soon as you pay and tell you who is coming."}</p>
            </fieldset>
          ) : <Loading label="Loading…" />}
        </section>

        <section className={`${card} space-y-4 xl:sticky xl:top-8`} aria-labelledby="fare-heading">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">{boat ? <Ship size={21} aria-hidden /> : <CarFront size={21} aria-hidden />}</span>
            <div>
              <h2 id="fare-heading" className="text-xl font-extrabold text-ink">{looking ? "Drivers" : "Price"}</h2>
              <p className="text-xs font-semibold text-muted">{boat ? "Boat · fixed price · private" : `${VEHICLE_LABEL[vehicle]} · ${TRIP_LABEL[trip]} · private`}</p>
            </div>
          </div>
          <div aria-live="polite" className="space-y-4">
            {from && (
              <div className="space-y-2 rounded-2xl bg-cream p-4 text-sm font-bold text-ink">
                <p className="flex items-center gap-2 break-words"><CircleDot size={16} className="shrink-0 text-primary" aria-hidden /> {from.name}</p>
                {needsDropoff && to ? <p className="flex items-center gap-2 break-words"><MapPin size={16} className="shrink-0 text-primary" aria-hidden /> {to.name}{trip === "two_way" ? " and back" : ""}</p> : null}
              </div>
            )}
            {looking && validRoute ? (
              <>
                <Loading label="We're looking for your ride, please wait a moment." />
                <p className="text-sm text-muted">Save this trip and we will remind you when a ride is available. You pay nothing now.</p>
              </>
            ) : priced && terms ? (
              <>
                <FareBreakdown fare={priced.fare} bookingFee={priced.bookingFee} total={priced.total} prepaid />
                {boat ? <p className="text-xs text-muted">Fixed boat price. The boat waits while you visit.</p> : null}
                <ul hidden={boat} className="space-y-1 text-xs text-muted">
                  {terms.km > 0 ? <li>About {terms.km.toFixed(1)} km by road{trip === "two_way" ? " each way" : ""}.</li> : null}
                  {terms.waitingFreeMinutes !== undefined ? <li>Your driver waits up to {terms.waitingFreeMinutes / 60} hours for free; after that {pesoExact(terms.waitingPerHour ?? 0)} per started hour, in cash, only if you agree in the app.</li> : null}
                  {terms.hours !== undefined ? <li>{terms.hours} hours and up to {terms.includedKm} km. Extra time {pesoExact(terms.overtimePerHour ?? 0)} per started hour and {pesoExact(terms.extraKm ?? 0)} per extra km, in cash, only if you agree in the app.</li> : null}
                </ul>
              </>
            ) : (
              <p className="text-sm text-muted">
                {!from || (needsDropoff && !to) ? looking ? "Choose where to go." : "Choose the places to see the price." : !validRoute ? "Choose a different drop-off."
                  : quote === undefined ? "Checking the price…"
                  : quote && "unavailable" in quote ? (quote.unavailable === "vehicle_coming_soon" ? `${VEHICLE_LABEL[vehicle]} rides are coming soon.` : "This trip can't be priced online. Choose other places.")
                  : "Rides are not open in this town yet."}
              </p>
            )}
          </div>
          <p className="flex gap-2 rounded-2xl bg-success-soft p-3 text-xs text-ink">
            <ShieldCheck size={16} className="shrink-0 text-success" aria-hidden /> Verified drivers under contract with Kadao. A driver who takes other passengers on your ride breaks the terms; report it in the app.
          </p>
          {(priced || (looking && validRoute)) && timeProblem ? <p className="text-sm font-semibold text-warning">{timeProblem}</p> : null}
          {error && <ErrorNote>{error}</ErrorNote>}
          {looking ? (
            <>
              {saved ? <p role="status" className="text-sm font-semibold text-success">Saved. We&apos;ll remind you when you can book it.</p> : null}
              <Button type="button" disabled={!validRoute || !!timeProblem || saved || submitting} onClick={() => void remindMe()} size="lg" className="w-full">
                {submitting ? "Saving…" : saved ? "Saved" : "Remind me when a ride is available"}
              </Button>
            </>
          ) : <Button type="button" disabled={!ready || submitting} onClick={() => void book()} size="lg" className="w-full">
            {submitting ? "Creating booking…" : priced ? `Continue to pay ${pesoExact(priced.total)}` : "Continue"} <ArrowRight size={16} aria-hidden />
          </Button>}
        </section>
      </div>

      {needsDropoff ? (
        <section hidden={!showMap} className={`${card} mx-auto mt-5 w-full max-w-[min(56rem,85svh)] space-y-3`} aria-labelledby="ride-map-heading">
          <h2 id="ride-map-heading" className="text-xl font-extrabold text-ink">Map</h2>
          <div id="ride-map-panel" hidden={!showMap} className="space-y-2">
            {showMap && <RidePlaceMap pickup={from?.id} dropoff={to?.id} onPickup={selectPickup} onDropoff={selectDropoff} disabled={submitting} />}
          </div>
        </section>
      ) : null}
    </div>
  );
}
