"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ArrowRight, Bell, Building2, Car, Map as MapIcon, MapPin, RotateCcw, ShieldAlert, Star, Tag } from "lucide-react";
import Link from "next/link";

import { Card, CardHeader } from "@/components/ui/card";
import { btn } from "@/components/ui/console-ui";
import { DashboardColumns, dashboardCard } from "@/components/ui/dashboard";

import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";

import { DriverPhoto } from "./driver-photo";
import { TouristAccountMenu } from "./tourist-account-menu";
import { TouristDriversCard } from "./tourist-drivers-card";
import { ACTIVE, StatusPill, statusKey } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";

/** Tourist dashboard (Superdesign "Kadao Tourist Dashboard"), limited to what Kadao really does. */
export function DashboardPage() {
  const onDate = manilaToday();
  const profile = useQuery(api.me.profile, {});
  const bookings = useQuery(api.bookings.mine, {});
  const credit = useQuery(api.bookings.creditBalance, {});
  const stays = useQuery(api.resorts.mine, {});
  const updates = useQuery(api.notifications.mine, {});
  const unread = useQuery(api.notifications.unreadCount, {}) ?? 0;
  const tenantSlug = profile?.tenantSlug;
  const launch = useQuery(api.catalog.launchStatus, tenantSlug ? { tenantSlug } : "skip");
  const ridesPaused = launch?.services?.rides === false;
  const toursPaused = launch?.services?.tours === false;
  const prices = useQuery(api.rideRates.priceList, tenantSlug && !ridesPaused ? { tenantSlug } : "skip");
  const tours = useQuery(api.catalog.tours, tenantSlug && launch?.settingsReady && !toursPaused ? { tenantSlug, onDate } : "skip");

  const firstName = profile?.name.split(" ")[0] ?? "";
  const active = bookings?.find((b) => ACTIVE.has(b.status));
  const history = (bookings ?? []).filter((b) => !ACTIVE.has(b.status)).slice(0, 4);
  const minFare = prices?.prices.length ? Math.min(...prices.prices.map((d) => d.fare)) : null;
  const minTour = tours?.length ? Math.min(...tours.map((t) => t.price)) : null;
  const slugOf = new Map(prices?.prices.map((d) => [d.name, d.id]));
  const promos = updates?.filter((update) => update.type === "promotion").slice(0, 3);

  return (
    <div className="min-w-0">
      <LiveBanner />
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 xl:mb-10">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Kumusta{firstName ? `, ${firstName}` : ""}!</h1>
          <p className="mt-1 text-muted">Ready to explore Bolinao today?</p>
        </div>
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/dashboard/updates" aria-label={unread ? `Updates, ${unread >= 100 ? "99+" : unread} unread` : "Updates"} className="relative grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-ink shadow-soft hover:bg-primary-soft">
            <Bell size={20} aria-hidden="true" />
            {unread ? <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-primary ring-2 ring-white" /> : null}
          </Link>
          {profile && <TouristAccountMenu profile={profile} />}
        </div>
      </header>

      <DashboardColumns columns="xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="min-w-0 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <QuickAction href={ridesPaused ? undefined : "/dashboard/book"} icon={Car} title="Book a ride" body="A private tricycle at Kadao's set price." price={minFare !== null ? `From ${pesoExact(minFare)}` : null} tone="bg-primary" />
            <QuickAction href={toursPaused ? undefined : "/dashboard/tours"} icon={MapIcon} title="Tours & arkila" body="Reserve a driver for a set itinerary and duration." price={minTour !== null ? `From ${pesoExact(minTour)}` : null} tone="bg-accent" />
          </div>

          <section aria-labelledby="active-trip">
            <CardHeader className="mb-4 justify-between">
              <h2 id="active-trip" className="text-2xl font-extrabold tracking-tight text-ink">Active trip</h2>
              <Link href="/dashboard/bookings" className="text-sm font-semibold text-primary">
                View all
              </Link>
            </CardHeader>
            <Card className="rounded-[2.5rem] border-white bg-white/75 p-5 sm:p-8">
              {bookings === undefined ? (
                <Loading />
              ) : active ? (
                <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(10rem,0.8fr)]">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <StatusPill status={statusKey(active)} />
                      <span className="text-xs font-semibold text-muted">Trip code {active.tripCode}</span>
                    </div>
                    <div className="space-y-4 border-l-2 border-primary/25 pl-4">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Pickup</p>
                        <p className="font-bold">{active.pickup}</p>
                        {active.pickupAt !== null ? <p className="text-xs text-muted">{manilaDateTime(active.pickupAt)}</p> : null}
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Destination</p>
                        <p className="font-bold">{active.destinationName}</p>
                      </div>
                    </div>
                    <Link href={active.status === "pending_payment" ? `/dashboard/checkout/${active._id}` : `/dashboard/bookings/${active._id}`}
                      className={`${btn.primary} inline-flex min-h-11 items-center gap-2`}>
                      <MapPin size={16} aria-hidden="true" />{active.status === "pending_payment" ? "Continue to payment" : "Track trip"}
                    </Link>
                  </div>
                  <div className="space-y-3 rounded-[1.75rem] border border-white bg-white/75 p-4 text-center">
                    {active.driver ? (
                      <>
                        <div className="flex justify-center"><DriverPhoto driver={active.driver} className="size-20 rounded-full border-4 border-white shadow-soft" /></div>
                        <div><p className="font-bold">{active.driver.name}</p><p className="text-xs text-muted">{active.driver.vehicleDescription} · {active.driver.plate}</p></div>
                        {active.driver.rating > 0 ? <p className="flex items-center justify-center gap-1 text-xs font-bold"><Star size={14} className="fill-star text-star" aria-hidden="true" />{active.driver.rating.toFixed(1)}</p> : null}
                      </>
                    ) : <p className="text-sm text-muted">Driver assignment pending</p>}
                    <p className="border-t border-line pt-3">
                      <span className="block text-[10px] font-bold uppercase tracking-widest text-muted">Fare · cash</span>
                      <span className="text-xl font-extrabold text-primary">{pesoExact(active.quote.fare)}</span>
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-[1.5rem] bg-cream p-6 text-center">
                  <p className="font-semibold text-ink">No trip right now</p>
                  <p className="mt-1 text-sm text-muted">Book a ride or a tour, and it shows up here.</p>
                </div>
              )}
            </Card>
          </section>

          <section aria-labelledby="history">
            <h2 id="history" className="mb-4 text-2xl font-extrabold tracking-tight text-ink">Recent history</h2>
            {bookings === undefined ? (
              <Loading />
            ) : history.length === 0 ? (
              <p className="text-sm text-muted">Your finished trips will appear here.</p>
            ) : (
              <ul className="space-y-3">
                {history.map((b) => {
                  const rebook = b.kind === "tour" && b.tour ? `/dashboard/tours?tour=${b.tour._id}` : b.pickupPlace?.startsWith("boat:") ? (b.destinationSlug ? `/dashboard/book?vehicle=boat&to=${b.destinationSlug}` : null) : b.pickupPlace && b.destinationSlug ? `/dashboard/book?${new URLSearchParams({ from: b.pickupPlace, to: b.destinationSlug })}` : slugOf.get(b.destinationName) ? `/dashboard/book?to=${slugOf.get(b.destinationName)}` : null;
                  return (
                    <li key={b._id}>
                      <Card className="flex flex-wrap items-center gap-3 border-white p-4 sm:p-5">
                        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><MapPin size={20} aria-hidden="true" /></span>
                        <Link href={`/dashboard/bookings/${b._id}`} className="min-w-0 flex-1 basis-32 hover:underline">
                          <p className="truncate font-semibold text-ink">{b.destinationName}</p>
                          <p className="text-xs text-muted">{manilaDateTime(b.pickupAt ?? b._creationTime)}</p>
                        </Link>
                        <span className="font-bold text-ink">{pesoExact(b.quote.fare)}</span>
                        <StatusPill status={statusKey(b)} />
                        {rebook ? (
                          <Link href={rebook} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-primary hover:bg-primary-soft">
                            <RotateCcw size={12} aria-hidden /> Rebook
                          </Link>
                        ) : null}
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <Card as="section" className={`${dashboardCard} scroll-mt-24 space-y-5 rounded-[2.5rem] border-white p-5 sm:p-7`} id="wallet" aria-labelledby="wallet-title">
            <h2 id="wallet-title" className="text-lg font-bold">Kadao Wallet</h2>
            <div className="rounded-[1.75rem] bg-gradient-to-br from-blue-700 to-violet-700 p-5 text-white sm:p-6">
              <p className="text-xs font-bold uppercase tracking-widest text-white/90">Total credits</p>
              <p className="mt-1 break-words text-3xl font-extrabold tabular-nums">{credit === undefined ? "…" : pesoExact(credit)}</p>
              <p className="mt-4 text-xs text-white/90">Used first on your next booking.</p>
              <Link href="/dashboard/wallet" className="mt-3 inline-flex min-h-11 items-center rounded-2xl bg-white/20 px-4 text-sm font-bold text-white hover:bg-white/30">Open wallet: history and cash-out</Link>
            </div>
            <section aria-labelledby="wallet-promos">
              <h3 id="wallet-promos" className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Recent promos</h3>
              {promos?.length ? (
                <ul className="space-y-2">
                  {promos.map((promo) => (
                    <li key={promo._id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pink text-ink"><Tag size={16} aria-hidden="true" /></span>
                      <div className="min-w-0 break-words"><p className="text-sm font-bold text-ink">{promo.title}</p><p className="text-xs text-muted">{promo.body}</p></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">{promos === undefined ? "Loading promotions…" : "No promotions yet."}</p>}
            </section>
          </Card>

          <TouristDriversCard />

          <Card as="section" className="scroll-mt-24 rounded-[2rem] border-primary/10 bg-primary-soft p-5 sm:p-6" id="help" aria-labelledby="help-title">
            <h2 id="help-title" className="flex items-center gap-2 text-lg font-bold text-ink">
              <ShieldAlert size={18} className="text-primary" aria-hidden="true" /> Need help?
            </h2>
            <p className="mt-2 text-sm text-muted">Find local contacts and help reporting a trip issue. Open your active trip to share an SOS.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link href="/guides#safety" className={`${btn.primary} inline-flex min-h-11 items-center`}>Safety & contacts</Link>
              <a href="tel:911" className="inline-flex min-h-11 items-center text-sm font-semibold text-danger hover:underline">Call 911</a>
            </div>
          </Card>

          <Card as="section" className={`${dashboardCard} p-5 sm:p-6`} aria-labelledby="stays">
            <h2 id="stays" className="mb-4 flex items-center gap-2 text-lg font-bold text-ink">
              <Building2 size={18} className="text-primary" aria-hidden /> Resort requests
            </h2>
            {stays === undefined ? (
              <Loading />
            ) : stays.length === 0 ? (
              <p className="text-sm text-muted">
                None yet. <Link href="/resorts" className="font-semibold text-primary">Browse resorts</Link>
              </p>
            ) : (
              <ul className="space-y-3">
                {stays.slice(0, 4).map((s) => (
                  <li key={s._id} className="rounded-2xl bg-cream p-4 text-sm">
                    <p className="font-semibold text-ink">{s.resortName}</p>
                    <p className="text-xs text-muted">
                      {s.status === "inquiry" ? "Inquiry" : `${s.roomName ?? "Room"} · ${s.checkIn} → ${s.checkOut}`} · <span className="font-semibold">{s.status}</span>
                    </p>
                    {s.reply ? <p className="mt-2 rounded-xl bg-white p-2 text-xs text-ink">Reply: {s.reply}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>


        </div>
      </DashboardColumns>
    </div>
  );
}

function QuickAction({ href, icon: Icon, title, body, price, tone }: { href?: string; icon: typeof Car; title: string; body: string; price: string | null; tone: "bg-primary" | "bg-accent" }) {
  const className = `relative min-w-0 overflow-hidden rounded-[2.5rem] p-6 shadow-soft sm:p-8 ${href ? tone === "bg-primary" ? "bg-primary text-white" : "bg-accent text-ink" : "bg-white text-muted"}`;
  const contents = <>
      <Icon size={88} strokeWidth={1.5} className="pointer-events-none absolute -right-3 -bottom-4 opacity-20" aria-hidden="true" />
      <h2 className="relative text-2xl font-extrabold">{title}</h2>
      <p className="relative mt-2 text-sm font-medium">{body}</p>
      <span className="relative mt-6 inline-flex items-center gap-2 rounded-xl bg-white/85 px-4 py-2 text-sm font-bold text-ink">
        {href ? price ?? "Browse options" : "Coming soon"} {href && <ArrowRight size={16} aria-hidden="true" />}
      </span>
  </>;
  return href
    ? <Link href={href} className={`${className} transition hover:brightness-95 motion-safe:active:scale-[0.98]`}>{contents}</Link>
    : <div className={className}>{contents}</div>;
}

/** Shown while something is happening (driver on the way, on a trip, food cooking or on the way): opens the live map. */
function LiveBanner() {
  const live = useQuery(api.live.mine, { today: manilaToday() });
  if (!live) return null;
  const first = live.rides[0]?.headline ?? (live.deliveries.length ? "Your food is on the way" : live.kitchen[0] ? `${live.kitchen[0].restaurant}: your order is ${live.kitchen[0].status === "ready" ? "ready" : "being made"}` : null);
  if (!first) return null;
  const more = live.rides.length + live.deliveries.length + live.kitchen.length - 1;
  return (
    <Link href="/dashboard/live" className="mb-6 flex items-center justify-between gap-3 rounded-[1.5rem] bg-gradient-to-r from-primary to-violet-600 p-4 text-white shadow-cta">
      <span className="flex min-w-0 items-center gap-3">
        <span className="relative flex size-3 shrink-0"><span className="absolute inline-flex size-full animate-ping rounded-full bg-white/70" /><span className="relative inline-flex size-3 rounded-full bg-white" /></span>
        <span className="min-w-0"><span className="block font-bold">{first}</span>{more > 0 ? <span className="text-sm text-white/85">and {more} more happening now</span> : null}</span>
      </span>
      <span className="shrink-0 text-sm font-bold underline">Open live map</span>
    </Link>
  );
}
