"use client";

import { PartnerTrafficCard } from "@/features/business/partner-traffic-card";
import { TrustPapersCard } from "@/features/business/trust-papers-card";
import { ConsoleSetupGate } from "@/features/auth/console-readiness";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { Banknote, Check, CircleCheck, CircleX, Headphones, Slash, X, Zap, Clock, MapPin, Power, ScanLine, ShieldAlert, Signal, Star } from "lucide-react";
import { TRIP_LABEL } from "@kadao/core";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Card } from "@/components/ui/card";
import { ContactButtons } from "@/components/ui/contact-buttons";
import { DashboardColumns, dashboardCard } from "@/components/ui/dashboard";

import { card, ErrorNote } from "@/features/tourist/tourist-ui";
import { chime } from "@/lib/chime";
import { errorText } from "@/lib/errors";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { useVisibleServerClock } from "@/lib/use-visible-server-clock";

import appPackage from "../../../package.json";

import { DriverLocationSharing } from "./driver-location-sharing";
import { DriverTripMap } from "./driver-trip-map";
import { TripQrScanner } from "./trip-qr-scanner";
import { Loading, PageLoading } from "@/components/ui/loading";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ChatToggle } from "@/features/chat/chat-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Home = NonNullable<ReturnType<typeof useQuery<typeof api.dispatch.driverHome>>>;
type Trip = Omit<NonNullable<Home["trip"]>, "codeCheck">;
type Offer = NonNullable<Home["offer"]>;

/** A pending application or a suspension gets an explanation instead of the dashboard (as in the app). */
export function DriverDashboard() {
  const account = useQuery(api.dispatch.driverAccount, {});
  if (account === undefined) return <PageLoading />;
  if (account?.status === "approved") return <ConsoleSetupGate><DriverHome /></ConsoleSetupGate>;
  const copy =
    account?.status === "pending"
      ? { title: "Application under review", body: "The Kadao admin is checking your license and vehicle papers. You can receive bookings once you are approved." }
      : account?.status === "suspended"
        ? { title: "Account suspended", body: "You cannot receive new bookings while a report is reviewed. Contact Kadao support." }
        : { title: "Not available", body: "This driver account cannot receive bookings. Contact Kadao support." };
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <section className={`${card} text-center`}>
        <h1 className="text-2xl font-extrabold text-ink">{copy.title}</h1>
        {account ? <p className="mt-1 text-sm text-muted">{account.name} · {account.plate}</p> : null}
        <p className="mt-3 text-muted">{copy.body}</p>
      </section>
      {account?.finishingTrip ? <TripCard key={account.finishingTrip.bookingId} trip={account.finishingTrip} finishOnly /> : null}
    </div>
  );
}

/** Superdesign "Kadao Driver Dashboard", on the real rules: one offer at a time, rotation, cash fares. */
function DriverHome() {
  const home = useQuery(api.dispatch.driverHome, { onDate: manilaToday() });
  const activity = useQuery(api.dispatch.driverActivity, {});
  const goOnline = useMutation(api.dispatch.goOnline);
  const checkOut = useMutation(api.dispatch.checkOut);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const now = useNow();
  const { isWebSocketConnected } = useConvexConnectionState();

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
      <h1 className="sr-only">Driver dashboard</h1>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <DashboardColumns columns="md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <header className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Driver status">
            <Stat label="Your turn" value={home.position.ride ? `#${home.position.ride}` : "—"} hint={home.position.ride ? "online" : trip ? "On a trip" : "Offline"} tone="text-primary" />
            <Stat label="Time active" value={formatDutyTime(home.dutyStartedAt, now)} />
            <Stat label="Free skips" value={home.freeSkipsPerDay === undefined ? String(home.skipsLeft) : `${home.skipsLeft}/${home.freeSkipsPerDay}`} hint="left" tone="text-[#7359ce]" />
            <a href={trip ? "#active-trip" : "#queue"} className="flex min-h-20 items-center justify-center gap-2 rounded-3xl border border-line bg-white px-3 text-center text-sm font-bold text-primary shadow-soft hover:border-primary">
              {trip ? <MapPin size={16} aria-hidden /> : <Power size={16} aria-hidden />}
              {trip ? "Trip details" : home.checkedIn ? "You are online" : "Go online"}
            </a>
          </header>
          {papersNotice(home.papers) ? (
            <p role="status" className={`rounded-3xl p-4 text-sm font-semibold ${papersNotice(home.papers)!.urgent ? "bg-danger-soft text-danger" : "bg-warning-soft text-ink"}`}>{papersNotice(home.papers)!.text}</p>
          ) : null}
          {offer ? <OfferCard key={offer.offerId} offer={offer} skipsLeft={home.skipsLeft} /> : null}
          {home.upcoming.length ? <UpcomingRides rides={home.upcoming} /> : null}

          {trip ? (
            <TripCard key={trip.bookingId} trip={trip} noShowWait={home.noShowWaitMinutes} />
          ) : (
            <section className={`${card} scroll-mt-24`} id="queue" aria-labelledby="queue-title">
              <h2 id="queue-title" className="text-lg font-bold text-ink">{home.checkedIn ? "You are online" : "You are offline"}</h2>
              {home.checkedIn ? (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted">Ride offers arrive here in turn; no need to refresh. Booked rides still reach you when you are offline.</p>
                  <Button type="button" disabled={busy !== null} onClick={() => void run("out", () => checkOut({}))} variant="outline" size="lg">
                    <Power size={16} aria-hidden /> {busy === "out" ? "Going offline…" : "Go offline"}
                  </Button>
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted">Go online when you are ready to drive. Rides due soon are offered to online drivers in turn; booked rides reach you either way.</p>
                  <Button type="button" disabled={busy !== null} onClick={() => void run("in", () => goOnline({}))} size="lg">
                    <Power size={16} aria-hidden /> {busy === "in" ? "Going online…" : "Go online"}
                  </Button>
                </div>
              )}
            </section>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
          <Card as="section" className={`${dashboardCard} p-6 text-ink`} aria-labelledby="earnings">
            <h2 id="earnings" className="text-lg font-bold">Today&apos;s Earnings</h2>
            <p className="mt-4 text-4xl font-extrabold tracking-tight">{pesoExact(home.today.cashFares + home.today.feeShare)}</p>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Cash collected</dt>
                <dd className="font-semibold">{pesoExact(home.today.cashFares)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Paid by Kadao (weekly)</dt>
                <dd className="font-semibold text-[#7359ce]">{pesoExact(home.today.feeShare)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-3">
                <dt className="text-muted">Completed trips</dt>
                <dd className="font-semibold">{home.today.trips}</dd>
              </div>
            </dl>
          </Card>

          <section className={card} aria-labelledby="rating">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="rating" className="text-lg font-bold text-ink">Driver Rating</h2>
                <p className="text-xs text-muted">{driver.tripCount} completed trips</p>
              </div>
              <p className="flex items-center gap-1.5 text-xl font-extrabold text-ink">
                <Star size={18} className="fill-star text-star" aria-hidden /> {driver.rating > 0 ? driver.rating.toFixed(1) : "—"}
              </p>
            </div>
            {activity?.recentReviews.some((r) => r.comment) ? (
              <ul className="mt-4 space-y-3">
                {activity.recentReviews
                  .filter((r) => r.comment)
                  .slice(0, 2)
                  .map((r) => (
                    <li key={r.id ?? `${r.at}-${r.comment}`} className="rounded-2xl bg-slate-50 p-3 text-sm">
                      <p className="italic text-ink">&ldquo;{r.comment}&rdquo;</p>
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

        <aside className="min-w-0 space-y-6">
          <PartnerTrafficCard />
          <TrustPapersCard />
          <div id="driver-location" className="scroll-mt-24">
            {trip ? <DriverTripLocation key={trip.bookingId} bookingId={trip.bookingId}
              place={trip.status === "in_progress" ? trip.destinationName : trip.pickup} /> :
              <DriverTripMap place="Waiting for your next trip" />}
          </div>
          <section className={card} aria-labelledby="history">
            <h2 id="history" className="mb-3 text-xs font-extrabold uppercase tracking-widest text-muted">Offer history</h2>
            {activity === undefined ? (
              <Loading />
            ) : activity.recentOffers.length === 0 ? (
              <p className="text-sm text-muted">Your offers will appear here.</p>
            ) : (
              <ul className="divide-y divide-line">
                {activity.recentOffers.map((o) => (
                  <li key={o.offerId} className="flex items-center gap-3 py-3 text-sm">
                    <OfferHistoryIcon response={o.response} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">
                        {o.pickup} → {o.destinationName}
                      </span>
                      <span className="text-xs text-muted">
                        {manilaDateTime(o.at)} · {o.kind}
                      </span>
                      <span className="mt-0.5 block"><OfferOutcome response={o.response} byDispatcher={o.byDispatcher} /></span>
                    </span>
                    <span className="font-bold text-ink">{pesoExact(o.fare)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={card} aria-labelledby="rules">
            <h2 id="rules" className="mb-3 text-lg font-bold text-ink">Offer rules</h2>
            <ul className="space-y-2 text-sm text-muted">
              <li>• {home.acceptWindowSeconds} seconds to accept or decline an offer.</li>
              <li>• Free skips keep your place; after that you move to the back.</li>
              <li>• Tours have their own rotation. After a trip, go online again.</li>
            </ul>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <a href="tel:911" className="grid min-h-20 place-items-center content-center gap-2 rounded-3xl border border-danger/15 bg-danger-soft p-2 text-xs font-bold text-danger"><ShieldAlert size={21} aria-hidden /> SOS / Safety</a>
            <Link href="/about" className="grid min-h-20 place-items-center content-center gap-2 rounded-3xl border border-line bg-white p-2 text-xs font-bold text-ink"><Headphones size={20} aria-hidden /> Support</Link>
          </div>
        </aside>
      </DashboardColumns>
      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span>App Version {appPackage.version} (Pilot)</span>
          <span role="status" className="inline-flex items-center gap-1"><Signal size={14} aria-hidden className={isWebSocketConnected ? "text-green-600" : ""} /> {isWebSocketConnected ? "Connected" : "Disconnected"}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="text-primary">Independent driver under contract with Kadao</span>
          {driver.licenseNo && <span className="text-ink">License {driver.licenseNo}</span>}
        </div>
      </footer>
    </div>
  );
}

function DriverTripLocation({ bookingId, place }: { bookingId: Id<"bookings">; place: string }) {
  const [position, setPosition] = useState<{ lat: number; lng: number; at: number } | null>(null);
  return <>
    <DriverTripMap bookingId={bookingId} sharedPosition={position} place={place} />
    <DriverLocationSharing bookingId={bookingId} onPosition={setPosition} />
  </>;
}

function formatDutyTime(startedAt: number | null | undefined, now: number) {
  if (startedAt == null) return "—";
  const minutes = Math.max(0, Math.floor((now - startedAt) / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

function Stat({ label, value, hint, tone = "text-ink" }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-3xl border border-line bg-white p-3.5 shadow-soft">
      <p className="text-[10px] font-bold uppercase tracking-widest text-muted">{label}</p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
        <p className={`text-xl font-extrabold tabular-nums ${tone}`}>{value}</p>
        {hint && <p className="text-[11px] text-muted">{hint}</p>}
      </div>
    </div>
  );
}

function OfferHistoryIcon({ response }: { response: string | null }) {
  const Icon = response === "accepted" ? Check : response === "declined" ? X : Slash;
  const tone = response === "accepted" ? "bg-success-soft text-success" : response === "declined" ? "bg-danger-soft text-danger" : "bg-cream text-muted";
  return <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={15} aria-hidden /></span>;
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
    chime();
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
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><Zap size={23} aria-hidden /></span>
            <div>
              <h2 id="offer" className="text-xl font-extrabold text-ink sm:text-2xl">Incoming Booking Offer</h2>
              <p className="text-sm text-muted">Accept within <span className={seconds !== null && seconds <= 10 ? "font-bold text-danger" : "font-bold text-primary"}>{seconds === null ? "syncing..." : seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`}</span></p>
            </div>
          </div>
          <div className="sm:text-right">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Estimated fare</p>
            <p className="text-3xl font-extrabold tabular-nums text-primary">{pesoExact(offer.fare)}</p>
          </div>
        </div>
        <div className="my-6 grid gap-5 lg:grid-cols-2">
          <div className="relative space-y-5 before:absolute before:left-[7px] before:top-4 before:h-10 before:border-l before:border-dashed before:border-line">
            <div className="relative flex gap-3">
              <span className="mt-1 size-4 shrink-0 rounded-full border-2 border-primary bg-white" aria-hidden />
              <div><p className="text-[10px] font-bold uppercase tracking-widest text-muted">Pickup</p><p className="font-bold text-ink">{offer.pickup}</p></div>
            </div>
            <div className="relative flex gap-3">
              <span className="mt-1 size-4 shrink-0 rounded-sm bg-[#BDB2FF]" aria-hidden />
              <div><p className="text-[10px] font-bold uppercase tracking-widest text-muted">Destination</p><p className="font-bold text-ink">{offer.destinationName}</p></div>
            </div>
          </div>
          <dl className="space-y-3 rounded-3xl border border-line bg-slate-50 p-5 text-sm">
            {offer.charter?.pickupAt ? <div className="flex justify-between gap-3"><dt className="text-muted">Pickup time</dt><dd className="text-right font-bold text-ink">{manilaDateTime(offer.charter.pickupAt)}</dd></div> : null}
            <div className="flex justify-between gap-3"><dt className="text-muted">Passenger</dt><dd className="font-bold text-ink">{offer.touristFirstName}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Trip type</dt><dd className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold uppercase text-primary">{offer.kind === "tour" ? "Tour" : offer.charter ? TRIP_LABEL[offer.charter.tripType] : "Ride"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">{offer.prepaid ? "You earn (paid by Kadao)" : "Kadao fee share"}</dt><dd className="font-bold text-ink">{pesoExact(offer.feeShare)}</dd></div>
          </dl>
        </div>
        {error ? <div className="mb-4"><ErrorNote>{error}</ErrorNote></div> : null}
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Button type="button" disabled={!open || busy !== null} onClick={() => answer(true)} size="lg" className="min-h-14 rounded-2xl">
            <CircleCheck size={20} aria-hidden /> {busy === "accept" ? "Accepting..." : "Accept Offer"}
          </Button>
          <Button type="button" disabled={!open || busy !== null} onClick={() => answer(false)} variant="outline" size="lg" className={`min-h-14 rounded-2xl ${skipsLeft > 0 ? "border-transparent bg-cream text-primary" : ""}`}>
            <CircleX size={18} aria-hidden />
            <span>{busy === "decline" ? "Saving..." : offer.advance ? "Decline" : skipsLeft > 0 ? "Skip" : "Decline"}<span className="block text-[10px] font-semibold">{offer.advance ? "Keeps your turn" : skipsLeft > 0 ? `${skipsLeft} left` : "Moves you to the back"}</span></span>
          </Button>
        </div>
      </div>
    </section>
  );
}

/** The trip being served: start and end by scanning the passenger's QR (decided 2026-12-21), confirming the exact cash amount. */
function TripCard({ trip, finishOnly = false, noShowWait = 15 }: { trip: Trip; finishOnly?: boolean; noShowWait?: number }) {
  const startTrip = useMutation(api.dispatch.startTrip);
  const endTrip = useMutation(api.dispatch.endTrip);
  const markNoShow = useMutation(api.dispatch.markNoShow);
  const cancelTrip = useMutation(api.dispatch.cancelTrip);
  const markArrived = useMutation(api.dispatch.markArrived);
  const confirm = useConfirm();
  const [scanning, setScanning] = useState<"start" | "end" | null>(null);
  const [busy, setBusy] = useState<"start" | "end" | "no_show" | "cancel" | "arrived" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cash = trip.cashDue;

  async function act(label: "start" | "end" | "no_show" | "cancel" | "arrived", fn: () => Promise<unknown>) {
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

  function start(scan: { code: string; secret: string | null }) {
    void act("start", async () => {
      const r = await startTrip({ bookingId: trip.bookingId as Id<"bookings">, tripCode: scan.code, secret: scan.secret ?? undefined, clientEventId: `${trip.bookingId}:start` });
      // A wrong code is returned (so the server can count it), not thrown.
      if (r) throw new ConvexError({ code: r.wrongTripCode.attemptsLeft > 0 ? "wrong_trip_code" : "trip_code_locked" });
    });
  }

  function end(drop: { secret?: string; passengerLeft?: boolean }) {
    void act("end", () => endTrip({ bookingId: trip.bookingId as Id<"bookings">, clientEventId: `${trip.bookingId}:end`, cashShown: cash, ...drop }));
  }

  return (
    <section id="active-trip" className={`${card} scroll-mt-24 border-2 border-primary`} aria-labelledby="trip">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="active-trip" className="text-lg font-bold text-ink">{trip.status === "in_progress" ? "On trip" : "Pick up your passenger"}</h2>
        <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{trip.kind === "tour" ? "Tour" : "Ride"}</span>
      </div>
      <p className="mt-3 text-xl font-bold text-ink">
        {trip.touristFirstName} · {trip.pickup}
      </p>
      <p className="mt-1 flex items-center gap-2 font-semibold text-ink">
        <MapPin size={16} className="text-danger" aria-hidden /> {trip.destinationName}
      </p>
      {trip.tour ? <p className="mt-1 text-sm text-muted">Stops: {trip.tour.stops.join(", ")} · back by {trip.tour.cutoffTime}</p> : null}
      {trip.route ? <p className="mt-1 text-sm text-muted">Suggested route: {trip.route.stops.join(" → ")}</p> : null}
      {trip.charter ? (
        <p className="mt-1 text-sm text-muted">
          Private {TRIP_LABEL[trip.charter.tripType].toLowerCase()}{trip.charter.pickupAt ? ` · pickup ${manilaDateTime(trip.charter.pickupAt)}` : ""}{trip.charter.returnAt ? ` · way back ${manilaDateTime(trip.charter.returnAt)}` : ""}{trip.charter.hours ? ` · ${trip.charter.hours} hours` : ""}. No other passengers.
        </p>
      ) : null}
      <div className="mt-4"><ContactButtons phone={trip.touristPhone} who={trip.touristFirstName} /></div>
      <div className="mt-3"><ChatToggle thread={{ kind: "ride", id: trip.bookingId }} label={`Message ${trip.touristFirstName}`} /></div>
      {!finishOnly && trip.status === "accepted" ? (
        trip.arrivedAt !== null
          ? <p role="status" className="mt-3 flex items-center gap-2 text-sm font-bold text-success"><CircleCheck size={16} aria-hidden /> {trip.touristFirstName} was told you arrived ({manilaDateTime(trip.arrivedAt)}).</p>
          : <Button type="button" disabled={busy !== null} variant="outline" size="lg" className="mt-3 w-full"
              onClick={() => void act("arrived", () => markArrived({ bookingId: trip.bookingId as Id<"bookings"> }))}>
              <MapPin size={16} aria-hidden /> {busy === "arrived" ? "Telling the passenger…" : "I've arrived at the pickup"}
            </Button>
      ) : null}
      <p className="mt-4 flex items-center gap-3 rounded-2xl bg-success-soft p-4 font-bold text-success">
        <Banknote size={20} aria-hidden /> {trip.prepaid ? (cash > 0 ? `Collect ${pesoExact(cash)} cash for the extras` : `Paid online: Kadao pays you ${pesoExact(trip.feeShare)}. Collect nothing.`) : `Collect ${pesoExact(cash)} cash at the end`}
      </p>


      {!finishOnly && trip.kind === "tour" && trip.status === "in_progress" && trip.tour ? <OvertimeControls bookingId={trip.bookingId as Id<"bookings">} overtime={trip.overtime} cutoff={trip.tour.cutoffTime} /> : null}
      {!finishOnly && trip.charter && trip.status === "in_progress" && trip.extraRates && trip.charter.tripType !== "one_way" ? <ExtrasControls bookingId={trip.bookingId as Id<"bookings">} tripType={trip.charter.tripType} extras={trip.extras} rates={trip.extraRates} /> : null}

      {error ? <div className="mt-4"><ErrorNote>{error}</ErrorNote></div> : null}

      {trip.status === "accepted" ? (
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <Button type="button" className="w-full" disabled={busy !== null} size="lg" onClick={() => { setError(null); setScanning("start"); }}>
            <ScanLine size={18} aria-hidden /> {busy === "start" ? "Starting…" : "Scan the passenger's QR to start"}
          </Button>
          <Button type="button" disabled={busy !== null} variant="outline" size="lg" onClick={async () => {
            if (!(await confirm({ title: "Mark the passenger as a no-show?", body: `You can do this at the pickup, ${noShowWait} minutes after the pickup time. Kadao checks your location.`, confirmLabel: "Mark no-show" }))) return;
            void act("no_show", async () => {
              if (!navigator.geolocation) throw new Error("Location is unavailable.");
              const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error("Allow location access to mark a no-show.")), { timeout: 10_000 });
              });
              await markNoShow({ bookingId: trip.bookingId as Id<"bookings">, lat: coords.latitude, lng: coords.longitude });
            });
          }}>{busy === "no_show" ? "Saving..." : "Mark no-show"}</Button>
          <Button type="button" disabled={busy !== null} variant="outline" size="lg" onClick={async () => {
            if (!(await confirm({ title: "Give this trip back?", body: "It goes to another driver and counts as a cancel on your record.", confirmLabel: "Give the trip back", danger: true }))) return;
            void act("cancel", () => cancelTrip({ bookingId: trip.bookingId as Id<"bookings"> }));
          }}>{busy === "cancel" ? "Giving back..." : "I can't make this pickup"}</Button>
        </div>
      ) : (
        <div className="mt-5 grid gap-2">
          <Button type="button" disabled={busy !== null} size="lg" className="w-full" onClick={() => { setError(null); setScanning("end"); }}>
            <ScanLine size={18} aria-hidden /> {busy === "end" ? "Ending…" : cash > 0 ? `Scan QR to end · ${pesoExact(cash)} received` : "Scan the passenger's QR to end"}
          </Button>
          <Button type="button" variant="outline" disabled={busy !== null} onClick={async () => {
            if (!(await confirm({ title: "Passenger already left?", body: trip.startedByAdmin ? "Kadao started this ride because the passenger's phone was off. End it when they get off. It does not count on your record." : "End the trip without the drop-off scan only if the passenger has gone. Kadao is told and it counts on your record.", confirmLabel: "End without scan" }))) return;
            end({ passengerLeft: true });
          }}>Passenger already left</Button>
        </div>
      )}
      <TripQrScanner open={scanning !== null} title={scanning === "end" ? "Scan at drop-off" : "Scan the trip QR"} onClose={() => setScanning(null)}
        onCode={(scan) => { const step = scanning; setScanning(null); if (step === "start") start(scan); else end({ secret: scan.secret ?? undefined }); }} />
    </section>
  );
}

/**
 * Booked rides this driver accepted for later (decided 2026-12-08). They become the current trip an hour
 * before pickup; until then the driver can keep taking trips that fit around them, or give one back.
 */
function UpcomingRides({ rides }: { rides: Home["upcoming"] }) {
  const cancelTrip = useMutation(api.dispatch.cancelTrip);
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <section className={card} aria-labelledby="upcoming-title">
      <h2 id="upcoming-title" className="text-lg font-bold text-ink">Booked rides</h2>
      <p className="mt-1 text-sm text-muted">You accepted these. Each becomes your current trip an hour before pickup.</p>
      {error ? <div className="mt-3"><ErrorNote>{error}</ErrorNote></div> : null}
      <ul className="mt-4 space-y-3">
        {rides.map((r) => (
          <li key={r.bookingId} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line p-4">
            <div className="text-sm">
              <p className="font-bold text-ink">{r.charter?.pickupAt ? manilaDateTime(r.charter.pickupAt) : ""} · {r.charter ? TRIP_LABEL[r.charter.tripType] : "Ride"}</p>
              <p className="text-muted">{r.touristFirstName} · {r.pickup}{r.destinationName ? ` to ${r.destinationName}` : ""}</p>
              <p className="text-muted">Kadao pays you {pesoExact(r.feeShare)}</p>
            </div>
            <Button type="button" variant="outline" size="lg" disabled={busy !== null} onClick={async () => {
              if (!(await confirm({ title: "Give this booked ride back?", body: "It goes to another driver. Close to pickup it counts as a cancel on your record.", confirmLabel: "Give it back", danger: true }))) return;
              setBusy(r.bookingId);
              setError(null);
              try { await cancelTrip({ bookingId: r.bookingId as Id<"bookings"> }); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
            }}>{busy === r.bookingId ? "Giving back…" : "Give back"}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Charter extras: waiting past the free time (two-way), or overtime and extra km (day tours), at the
 * rates saved with the booking. The tourist must confirm the exact amount before it is cash to collect.
 */
function ExtrasControls({ bookingId, tripType, extras, rates }: { bookingId: Id<"bookings">; tripType: "two_way" | "half_day" | "whole_day"; extras: Trip["extras"]; rates: NonNullable<Trip["extraRates"]> }) {
  const propose = useMutation(api.charterExtras.propose);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState("60");
  const [km, setKm] = useState("0");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const twoWay = tripType === "two_way";

  if (extras?.status === "confirmed") return <p className="mt-4 rounded-2xl bg-primary-soft p-3 font-bold text-primary">Extras confirmed: {pesoExact(extras.amount)} cash</p>;
  if (extras?.status === "proposed" && !open) {
    return (
      <div className="mt-4 rounded-2xl bg-warning-soft p-3">
        <p className="font-bold text-warning">Waiting for the passenger to confirm {pesoExact(extras.amount)}</p>
        <p className="text-xs text-muted">Collect it only after they confirm in their app.</p>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="mt-4 space-y-2">
        {extras?.status === "declined" ? <p className="text-sm text-danger">The passenger declined the extras.</p> : null}
        <Button type="button" onClick={() => setOpen(true)} variant="outline" size="lg">
          <Clock size={16} aria-hidden /> {twoWay ? "Ask for waiting time" : "Ask for overtime or extra km"}
        </Button>
      </div>
    );
  }
  return (
    <form className="mt-4 space-y-3 rounded-2xl border border-line p-4" onSubmit={(e) => {
      e.preventDefault();
      setPending(true);
      setError(null);
      const m = Number(minutes) || 0;
      propose({ bookingId, waitingMinutes: twoWay ? m : 0, overtimeMinutes: twoWay ? 0 : m, extraKm: twoWay ? 0 : Number(km) || 0 })
        .then(() => setOpen(false))
        .catch((err: unknown) => setError(errorText(err)))
        .finally(() => setPending(false));
    }}>
      <label className="grid gap-1 text-sm font-semibold text-ink">
        {twoWay ? `Minutes waited past the free ${rates.waitingFreeMinutes ?? 0} min` : "Minutes past the package"}
        <Input className="min-h-11 rounded-2xl px-4" type="number" min="0" max="720" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        <span className="text-xs font-normal text-muted">{pesoExact((twoWay ? rates.waitingPerHour : rates.overtimePerHour) ?? 0)} per started hour</span>
      </label>
      {twoWay ? null : (
        <label className="grid gap-1 text-sm font-semibold text-ink">
          Kilometres past the included {rates.includedKm ?? 0} km
          <Input className="min-h-11 rounded-2xl px-4" type="number" min="0" max="300" step="0.1" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} />
          <span className="text-xs font-normal text-muted">{pesoExact(rates.extraKm ?? 0)} per started km</span>
        </label>
      )}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex gap-2">
        <Button type="button" onClick={() => setOpen(false)} variant="outline" size="lg">Cancel</Button>
        <Button type="submit" disabled={pending} size="lg">{pending ? "Sending…" : "Ask the passenger"}</Button>
      </div>
    </form>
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
        <Button type="button" onClick={() => setOpen(true)} variant="outline" size="lg">
          <Clock size={16} aria-hidden /> Add time / one more stop
        </Button>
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
      <Input className="min-h-11 rounded-2xl px-4" placeholder="Extra stop (optional)" maxLength={80} value={stop} onChange={(e) => setStop(e.target.value)} />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex gap-2">
        <Button type="button" onClick={() => setOpen(false)} variant="outline" size="lg">
          Cancel
        </Button>
        <Button type="button"
          disabled={pending}
          onClick={() => {
            setPending(true);
            setError(null);
            propose({ bookingId, minutesPastCutoff: minutes, extraStop: stop.trim() || null })
              .then(() => setOpen(false))
              .catch((e: unknown) => setError(errorText(e)))
              .finally(() => setPending(false));
          }}
          size="lg"
 >
          {pending ? "Sending…" : "Ask the tourist"}
        </Button>
      </div>
    </div>
  );
}

/** R-07: what to tell the driver about their license and OR/CR, or null when nothing is due soon. */
function papersNotice(p: { state: "missing" | "valid" | "expiring" | "expired"; first: { paper: "license" | "registration"; expiresOn: string; daysLeft: number } | null }) {
  const paper = p.first ? (p.first.paper === "license" ? "driver's license" : "vehicle OR/CR") : "";
  if (p.state === "expired") return { urgent: true, text: `Your ${paper} expired on ${p.first!.expiresOn}. You won't get offers until you show the renewed ${paper} to Kadao.` };
  if (p.state === "expiring") return { urgent: false, text: `Your ${paper} expires ${p.first!.daysLeft === 0 ? "today" : p.first!.daysLeft === 1 ? "tomorrow" : `in ${p.first!.daysLeft} days`} (${p.first!.expiresOn}). Renew it and show it to Kadao to keep getting offers.` };
  return null;
}
