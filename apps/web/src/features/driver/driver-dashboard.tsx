"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { Banknote, CircleDot, Clock, Hash, MapPin, Power, ShieldAlert, ShieldCheck, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Card } from "@/components/ui/card";
import { DashboardColumns, dashboardCard } from "@/components/ui/dashboard";

import { button, card, ErrorNote, input } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";
import { useVisibleServerClock } from "@/lib/use-visible-server-clock";

import { DriverLocationSharing } from "./driver-location-sharing";
import { DriverTripMap } from "./driver-trip-map";
import { Loading, PageLoading } from "@/components/ui/loading";

type Home = NonNullable<ReturnType<typeof useQuery<typeof api.dispatch.driverHome>>>;
type Trip = NonNullable<Home["trip"]>;
type Offer = NonNullable<Home["offer"]>;

/** The fare plus overtime the tourist confirmed: what the driver collects in cash. */
const cashToCollect = (trip: Pick<Trip, "fare" | "overtime">) => trip.fare + (trip.overtime?.status === "confirmed" ? trip.overtime.amount : 0);

/** A pending application or a suspension gets an explanation instead of the dashboard (as in the app). */
export function DriverDashboard() {
  const account = useQuery(api.dispatch.driverAccount, {});
  if (account === undefined) return <PageLoading />;
  if (account?.status === "approved") return <DriverHome />;
  const copy =
    account?.status === "pending"
      ? { title: "Application under review", body: "The TODA and the Kadao admin are checking your documents. You can receive bookings once you are approved." }
      : account?.status === "suspended"
        ? { title: "Account suspended", body: "You cannot receive new bookings while a report is reviewed. Contact the TODA office." }
        : { title: "Not available", body: "This driver account cannot receive bookings. Contact the TODA office." };
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <section className={`${card} text-center`}>
        <h1 className="text-2xl font-extrabold text-ink">{copy.title}</h1>
        {account ? <p className="mt-1 text-sm text-muted">{account.name} · {account.plate}</p> : null}
        <p className="mt-3 text-muted">{copy.body}</p>
      </section>
      {account?.finishingTrip ? <TripCard trip={account.finishingTrip} finishOnly /> : null}
    </div>
  );
}

/** Superdesign "Kadao Driver Dashboard", on the real rules: one offer at a time, rotation, cash fares. */
function DriverHome() {
  const home = useQuery(api.dispatch.driverHome, { onDate: manilaToday() });
  const activity = useQuery(api.dispatch.driverActivity, {});
  const checkIn = useMutation(api.dispatch.checkIn);
  const checkOut = useMutation(api.dispatch.checkOut);
  const [terminalCode, setTerminalCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);

  async function run(label: string, fn: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  if (!home) return <PageLoading />;
  const { driver, trip, offer } = home;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{driver.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            {driver.plate} · {driver.vehicleDescription}
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">
              <ShieldCheck size={12} aria-hidden /> Verified driver
            </span>
          </p>
        </div>
        <span className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${home.checkedIn ? "bg-success-soft text-success" : "bg-cream text-muted"}`}>
          <span className={`size-2.5 rounded-full ${home.checkedIn ? "bg-success" : "bg-faint"}`} /> {home.checkedIn ? "Online · in line" : trip ? "On a trip" : "Offline"}
        </span>
      </header>

      {error ? <ErrorNote>{error}</ErrorNote> : null}

      <DashboardColumns>
        <div className="space-y-6 lg:col-span-2">
          {offer ? <OfferCard key={offer.offerId} offer={offer} skipsLeft={home.skipsLeft} /> : null}

          {trip ? (
            <TripCard trip={trip} />
          ) : (
            <section className={card} aria-labelledby="queue">
              <h2 id="queue" className="text-lg font-bold text-ink">Terminal line · {home.terminal.name}</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Stat label="Ride line" value={home.position.ride ? `#${home.position.ride}` : "—"} hint={home.position.ride ? `of ${home.lineLength}` : "not in line"} />
                <Stat label="Tour line" value={home.position.tour ? `#${home.position.tour}` : "—"} hint="separate rotation" />
                <Stat label="Free skips" value={String(home.skipsLeft)} hint="left today" />
              </div>
              {home.checkedIn ? (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted">Waiting at {home.terminal.name}. Offers arrive here in turn; no need to refresh.</p>
                  <button type="button" disabled={busy !== null} onClick={() => void run("out", () => checkOut({}))} className={button.outline}>
                    <Power size={16} aria-hidden /> {busy === "out" ? "Going off duty…" : "Go off duty"}
                  </button>
                </div>
              ) : (
                <form
                  className="mt-5 flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("in", () => checkIn({ terminalCode }));
                  }}
                >
                  <label className="min-w-56 flex-1">
                    <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted">Terminal code (on the terminal sign)</span>
                    <input className={input} placeholder="e.g. BLN-T1" autoCapitalize="characters" autoComplete="off" value={terminalCode} onChange={(e) => setTerminalCode(e.target.value)} />
                  </label>
                  <button type="submit" disabled={busy !== null || !terminalCode.trim()} className={button.primary}>
                    {busy === "in" ? "Checking in…" : "Check in"}
                  </button>
                </form>
              )}
            </section>
          )}

          <div className="grid gap-6 xl:grid-cols-2">
          <Card as="section" className={`${dashboardCard} p-6 text-ink`} aria-labelledby="earnings">
            <h2 id="earnings" className="text-sm font-bold uppercase tracking-widest text-muted">Today?s Earnings</h2>
            <p className="mt-3 text-4xl font-extrabold">{pesoExact(home.today.cashFares + home.today.feeShare)}</p>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">TODA fares (cash)</dt>
                <dd className="font-semibold">{pesoExact(home.today.cashFares)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Kadao fee share</dt>
                <dd className="font-semibold">{pesoExact(home.today.feeShare)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Completed trips</dt>
                <dd className="font-semibold">{home.today.trips}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-muted">The fee share is paid out on the schedule agreed with the TODA.</p>
          </Card>

          <section className={card} aria-labelledby="rating">
            <h2 id="rating" className="text-lg font-bold text-ink">Your rating</h2>
            <p className="mt-2 flex items-center gap-2 text-3xl font-extrabold text-ink">
              <Star size={26} className="fill-star text-star" aria-hidden /> {driver.tripCount > 0 ? driver.rating.toFixed(1) : "—"}
            </p>
            <p className="text-sm text-muted">{driver.tripCount} trips</p>
            {activity?.recentReviews.some((r) => r.comment) ? (
              <ul className="mt-4 space-y-3">
                {activity.recentReviews
                  .filter((r) => r.comment)
                  .slice(0, 3)
                  .map((r) => (
                    <li key={r.at} className="rounded-2xl bg-cream p-3 text-sm">
                      <p className="text-ink">&ldquo;{r.comment}&rdquo;</p>
                      <p className="mt-1 text-xs text-muted">
                        {r.rating} ★ · {manilaDateTime(r.at)}
                      </p>
                    </li>
                  ))}
              </ul>
            ) : null}
          </section>
          </div>
        </div>

        <div className="space-y-6">
          <section className={card} aria-labelledby="history">
            <h2 id="history" className="mb-4 text-lg font-bold text-ink">Offer history</h2>
            {activity === undefined ? (
              <Loading />
            ) : activity.recentOffers.length === 0 ? (
              <p className="text-sm text-muted">Your offers will appear here.</p>
            ) : (
              <ul className="divide-y divide-line">
                {activity.recentOffers.map((o) => (
                  <li key={o.offerId} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                    <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                      <span className="block truncate font-semibold text-ink">
                        {o.pickup} → {o.destinationName}
                      </span>
                      <span className="text-xs text-muted">
                        {manilaDateTime(o.at)} · {o.kind}
                      </span>
                    </span>
                    <span className="font-bold text-ink">{pesoExact(o.fare)}</span>
                    <OfferOutcome response={o.response} byDispatcher={o.byDispatcher} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={card} aria-labelledby="rules">
            <h2 id="rules" className="mb-3 text-lg font-bold text-ink">Queue rules (TODA)</h2>
            <ul className="space-y-2 text-sm text-muted">
              <li>• {home.acceptWindowSeconds} seconds to accept or decline an offer.</li>
              <li>• Free skips keep your place; after that you move to the back.</li>
              <li>• Tours have their own rotation. After a trip, check in again.</li>
            </ul>
          </section>

          <section className="rounded-[2rem] border border-danger/20 bg-danger-soft p-6">
            <h2 className="flex items-center gap-2 font-bold text-danger">
              <ShieldAlert size={18} aria-hidden /> Safety
            </h2>
            <p className="mt-2 text-sm text-ink">In an emergency call 911, then tell the TODA dispatcher.</p>
            <a href="tel:911" className={`${button.danger} mt-4`}>
              Call 911
            </a>
          </section>
        </div>
      </DashboardColumns>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl bg-cream p-4">
      <p className="text-[10px] font-bold uppercase tracking-widest text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-ink">{value}</p>
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}

const OUTCOME: Record<string, { label: string; tone: string }> = {
  accepted: { label: "Accepted", tone: "bg-success-soft text-success" },
  declined: { label: "Declined", tone: "bg-warning-soft text-warning" },
  expired: { label: "Expired", tone: "bg-cream text-muted" },
};

function OfferOutcome({ response, byDispatcher }: { response: string | null; byDispatcher: boolean }) {
  const o = response === null ? { label: "Open", tone: "bg-primary-soft text-primary" } : (OUTCOME[response] ?? OUTCOME.expired!);
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${o.tone}`}>{o.label}{byDispatcher ? " · dispatcher" : ""}</span>;
}

/** One offer, decided by the server's clock: 30 s to accept or decline. Alerts with a short tone where the browser allows. */
function OfferCard({ offer, skipsLeft }: { offer: Offer; skipsLeft: number }) {
  const respond = useMutation(api.dispatch.respond);
  const now = useVisibleServerClock(offer.offerId);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remaining = now === null ? null : Math.max(0, offer.expiresAt - now);
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);
  const windowMs = offer.expiresAt - offer.createdAt;
  const fraction = remaining !== null && windowMs > 0 ? Math.min(1, remaining / windowMs) : 1;
  const open = seconds !== null && seconds > 0;

  useEffect(() => {
    // A short two-note alert; browsers may block audio until the page has been clicked once.
    try {
      const AudioCtx = window.AudioContext;
      const ctx = new AudioCtx();
      [0, 0.25].forEach((t, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = i === 0 ? 880 : 1175;
        gain.gain.setValueAtTime(0.15, ctx.currentTime + t);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + t);
        osc.stop(ctx.currentTime + t + 0.22);
      });
      setTimeout(() => void ctx.close(), 1000);
    } catch {
      // No audio available: the card itself is the alert.
    }
    const title = document.title;
    document.title = "New offer · Kadao";
    return () => {
      document.title = title;
    };
  }, []);

  const answer = (accept: boolean) => {
    setBusy(accept ? "accept" : "decline");
    setError(null);
    respond({ offerId: offer.offerId as Id<"offers">, accept })
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setBusy(null));
  };

  return (
    <section aria-live="assertive" aria-labelledby="offer" className="overflow-hidden rounded-[2.5rem] border-2 border-primary bg-white shadow-xl">
      <div className="h-2 bg-primary-soft">
        <div className={`h-full transition-[width] duration-200 ${seconds !== null && seconds <= 10 ? "bg-danger" : "bg-primary"}`} style={{ width: `${fraction * 100}%` }} />
      </div>
      <div className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="offer" className="text-xl font-extrabold text-ink">New {offer.kind === "tour" ? "tour" : "ride"} offer</h2>
            <p className="text-sm text-muted">Accept within {Math.round(windowMs / 1000)} seconds</p>
          </div>
          <span className={`rounded-full px-4 py-2 text-lg font-extrabold tabular-nums ${seconds !== null && seconds <= 10 ? "bg-danger-soft text-danger" : "bg-primary-soft text-primary"}`}>
            {seconds === null ? "Syncing…" : `${seconds}s`}
          </span>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="space-y-3">
            <p className="flex items-start gap-3">
              <CircleDot size={18} className="mt-0.5 text-primary" aria-hidden />
              <span>
                <span className="block text-[10px] font-bold uppercase tracking-widest text-muted">Pickup</span>
                <span className="font-semibold text-ink">{offer.pickup}</span>
              </span>
            </p>
            <p className="flex items-start gap-3">
              <MapPin size={18} className="mt-0.5 text-danger" aria-hidden />
              <span>
                <span className="block text-[10px] font-bold uppercase tracking-widest text-muted">Destination</span>
                <span className="font-semibold text-ink">{offer.destinationName}</span>
              </span>
            </p>
            <p className="text-sm text-muted">Passenger: {offer.touristFirstName}</p>
          </div>
          <div className="rounded-2xl bg-cream p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted">{offer.kind === "tour" ? "Tour package · cash" : "TODA fare · cash"}</p>
            <p className="text-3xl font-extrabold text-primary">{pesoExact(offer.fare)}</p>
            <p className="mt-1 text-sm text-muted">+ {pesoExact(offer.feeShare)} Kadao fee share</p>
          </div>
        </div>
        {error ? <div className="mt-4"><ErrorNote>{error}</ErrorNote></div> : null}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <button type="button" disabled={!open || busy !== null} onClick={() => answer(false)} className={button.outline}>
            {busy === "decline" ? "…" : `Decline · ${skipsLeft > 0 ? `${skipsLeft} free skip${skipsLeft === 1 ? "" : "s"} left` : "moves you to the back"}`}
          </button>
          <button type="button" disabled={!open || busy !== null} onClick={() => answer(true)} className={button.primary}>
            {busy === "accept" ? "Accepting…" : "Accept offer"}
          </button>
        </div>
      </div>
    </section>
  );
}

/** The trip being served: start with the tourist's code, end by confirming the exact cash amount. */
function TripCard({ trip, finishOnly = false }: { trip: Trip; finishOnly?: boolean }) {
  const startTrip = useMutation(api.dispatch.startTrip);
  const endTrip = useMutation(api.dispatch.endTrip);
  const markNoShow = useMutation(api.dispatch.markNoShow);
  const cancelTrip = useMutation(api.dispatch.cancelTrip);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"start" | "end" | "no_show" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cash = cashToCollect(trip);

  async function act(label: "start" | "end" | "no_show" | "cancel", fn: () => Promise<unknown>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={`${card} border-2 border-primary`} aria-labelledby="trip">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="trip" className="text-lg font-bold text-ink">{trip.status === "in_progress" ? "On trip" : "Pick up your passenger"}</h2>
        <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{trip.kind === "tour" ? "Tour" : "Ride"}</span>
      </div>
      <p className="mt-3 text-xl font-bold text-ink">
        {trip.touristFirstName} · {trip.pickup}
      </p>
      <p className="mt-1 flex items-center gap-2 font-semibold text-ink">
        <MapPin size={16} className="text-danger" aria-hidden /> {trip.destinationName}
      </p>
      {trip.tour ? <p className="mt-1 text-sm text-muted">Stops: {trip.tour.stops.join(", ")} · back by {trip.tour.cutoffTime}</p> : null}
      <p className="mt-4 flex items-center gap-3 rounded-2xl bg-success-soft p-4 font-bold text-success">
        <Banknote size={20} aria-hidden /> Collect {pesoExact(cash)} cash at the end
      </p>

      {!finishOnly && <DriverLocationSharing key={trip.bookingId} bookingId={trip.bookingId as Id<"bookings">} />}
      {!finishOnly && <DriverTripMap key={`map-${trip.bookingId}`} bookingId={trip.bookingId as Id<"bookings">} />}

      {!finishOnly && trip.kind === "tour" && trip.status === "in_progress" && trip.tour ? <OvertimeControls bookingId={trip.bookingId as Id<"bookings">} overtime={trip.overtime} cutoff={trip.tour.cutoffTime} /> : null}

      {error ? <div className="mt-4"><ErrorNote>{error}</ErrorNote></div> : null}

      {trip.status === "accepted" ? (
        <form
          className="mt-5 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act("start", async () => {
              const r = await startTrip({ bookingId: trip.bookingId as Id<"bookings">, tripCode: code, clientEventId: `${trip.bookingId}:start` });
              // A wrong code is returned (so the server can count it), not thrown.
              if (r) throw new ConvexError({ code: r.wrongTripCode.attemptsLeft > 0 ? "wrong_trip_code" : "trip_code_locked" });
              setCode("");
            });
          }}
        >
          <label className="min-w-56 flex-1">
            <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted">Tourist&apos;s trip code</span>
            <span className="relative block">
              <Hash size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
              <input className={`${input} pl-10 uppercase`} placeholder="e.g. BLN-7K2Q" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
            </span>
          </label>
          <button type="submit" disabled={busy !== null || code.trim().length < 4} className={button.primary}>
            {busy === "start" ? "Starting…" : "Start trip"}
          </button>
          <button type="button" disabled={busy !== null} className={button.outline} onClick={() => {
            if (!window.confirm("Mark the passenger as a no-show? You must wait 15 minutes and share your pickup location.")) return;
            void act("no_show", async () => {
              if (!navigator.geolocation) throw new Error("Location is unavailable.");
              const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error("Allow location access to mark a no-show.")), { timeout: 10_000 });
              });
              await markNoShow({ bookingId: trip.bookingId as Id<"bookings">, lat: coords.latitude, lng: coords.longitude });
            });
          }}>{busy === "no_show" ? "Saving..." : "Mark no-show"}</button>
          <button type="button" disabled={busy !== null} className={button.outline} onClick={() => {
            if (!window.confirm("Give this trip back? It goes to the next driver in line and counts as a cancel on your record.")) return;
            void act("cancel", () => cancelTrip({ bookingId: trip.bookingId as Id<"bookings"> }));
          }}>{busy === "cancel" ? "Giving back..." : "I can't make this pickup"}</button>
        </form>
      ) : (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void act("end", () => endTrip({ bookingId: trip.bookingId as Id<"bookings">, clientEventId: `${trip.bookingId}:end`, cashShown: cash }))}
          className={`${button.primary} mt-5 w-full`}
        >
          {busy === "end" ? "Ending…" : `End trip · ${pesoExact(cash)} received`}
        </button>
      )}
    </section>
  );
}

/** D-07: ask for time past the cutoff (optionally one more stop). The tourist must confirm it. */
function OvertimeControls({ bookingId, overtime, cutoff }: { bookingId: Id<"bookings">; overtime: Trip["overtime"]; cutoff: string }) {
  const propose = useMutation(api.tours.proposeOvertime);
  const [minutes, setMinutes] = useState(60);
  const [stop, setStop] = useState("");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (overtime?.status === "confirmed") {
    return <p className="mt-4 rounded-2xl bg-primary-soft p-3 font-bold text-primary">Extra time confirmed: {overtime.minutesPastCutoff} min · {pesoExact(overtime.amount)} cash</p>;
  }
  if (overtime?.status === "proposed" && !open) {
    return (
      <div className="mt-4 rounded-2xl bg-warning-soft p-3">
        <p className="font-bold text-warning">Waiting for the tourist to confirm {pesoExact(overtime.amount)}</p>
        <p className="text-xs text-muted">Do not add the time until they confirm in their app.</p>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="mt-4 space-y-2">
        {overtime?.status === "declined" ? <p className="text-sm text-danger">The tourist declined the extra time. Finish by {cutoff}.</p> : null}
        <button type="button" onClick={() => setOpen(true)} className={button.outline}>
          <Clock size={16} aria-hidden /> Add time / one more stop
        </button>
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-line p-4">
      <fieldset>
        <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Minutes past {cutoff}</legend>
        <div className="flex flex-wrap gap-2">
          {[30, 60, 90, 120].map((m) => (
            <label key={m} className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold ${m === minutes ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
              <input type="radio" name="overtime-minutes" checked={m === minutes} onChange={() => setMinutes(m)} className="sr-only" />
              {m} min
            </label>
          ))}
        </div>
      </fieldset>
      <input className={input} placeholder="Extra stop (optional)" maxLength={80} value={stop} onChange={(e) => setStop(e.target.value)} />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className={button.outline}>
          Cancel
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setPending(true);
            setError(null);
            propose({ bookingId, minutesPastCutoff: minutes, extraStop: stop.trim() || null })
              .then(() => setOpen(false))
              .catch((e: unknown) => setError(errorText(e)))
              .finally(() => setPending(false));
          }}
          className={button.primary}
        >
          {pending ? "Sending…" : "Ask the tourist"}
        </button>
      </div>
    </div>
  );
}
