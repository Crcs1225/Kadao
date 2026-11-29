"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { ArrowRight, Bell, Building2, Car, Map as MapIcon, RotateCcw, ShieldAlert, Wallet } from "lucide-react";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { DashboardColumns, dashboardCard } from "@/components/ui/dashboard";

import { TENANT } from "@/features/site/site-parts";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";

import { ACTIVE, button, card, StatusPill, statusKey } from "./tourist-ui";

/** Tourist dashboard (Superdesign "Kadao Tourist Dashboard"), limited to what Kadao really does. */
export function DashboardPage() {
  const onDate = manilaToday();
  const profile = useQuery(api.me.profile, {});
  const bookings = useQuery(api.bookings.mine, {});
  const credit = useQuery(api.bookings.creditBalance, {});
  const stays = useQuery(api.resorts.mine, {});
  const updates = useQuery(api.notifications.mine, {});
  const markAllRead = useMutation(api.notifications.markAllRead);
  const fares = useQuery(api.catalog.destinations, { tenantSlug: TENANT, onDate });
  const tours = useQuery(api.catalog.tours, { tenantSlug: TENANT, onDate });

  const firstName = profile?.name.split(" ")[0] ?? "";
  const active = bookings?.find((b) => ACTIVE.has(b.status));
  const history = (bookings ?? []).filter((b) => !ACTIVE.has(b.status)).slice(0, 4);
  const minFare = fares?.destinations.length ? Math.min(...fares.destinations.map((d) => d.fare)) : null;
  const minTour = tours?.length ? Math.min(...tours.map((t) => t.price)) : null;
  const slugOf = new Map(fares?.destinations.map((d) => [d.name, d.slug]));
  const unread = updates?.filter((n) => !n.read).length ?? 0;

  return (
    <div className="mx-auto max-w-[88rem]">
      <header className="mb-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Kumusta{firstName ? `, ${firstName}` : ""}!</h1>
        <p className="mt-1 text-muted">Ready to explore Bolinao today?</p>
      </header>

      <DashboardColumns>
        <div className="space-y-6 lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <QuickAction href="/dashboard/book" icon={Car} title="Book a ride" body="A TODA tricycle at the official fare." price={minFare !== null ? `From ${pesoExact(minFare)}` : null} tone="bg-primary" />
            <QuickAction href="/dashboard/tours" icon={MapIcon} title="Book a tour" body="Several spots in one trip, one driver." price={minTour !== null ? `From ${pesoExact(minTour)}` : null} tone="bg-accent" />
          </div>

          <Card as="section" className={`${dashboardCard} p-5 sm:p-8`} aria-labelledby="active-trip">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="active-trip" className="text-lg font-bold text-ink">Active trip</h2>
              <Link href="/dashboard/bookings" className="text-sm font-semibold text-primary">
                View all
              </Link>
            </div>
            {bookings === undefined ? (
              <p className="text-sm text-muted">Loading…</p>
            ) : active ? (
              <Link href={`/dashboard/bookings/${active._id}`} className="block rounded-[1.5rem] border border-white bg-cream p-5 text-ink transition hover:bg-primary-soft">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-primary">{statusLabel(statusKey(active))}</span>
                  <span className="text-sm font-semibold">Trip code {active.tripCode}</span>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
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
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4">
                  <p className="text-sm">{active.driver ? `${active.driver.name} · ${active.driver.vehicleDescription} · ${active.driver.plate}` : "Driver not assigned yet"}</p>
                  <p className="text-right">
                    <span className="block text-[10px] font-bold uppercase tracking-widest text-muted">Fare · cash</span>
                    <span className="font-extrabold">{pesoExact(active.quote.fare)}</span>
                  </p>
                </div>
              </Link>
            ) : (
              <div className="rounded-[1.5rem] bg-cream p-6 text-center">
                <p className="font-semibold text-ink">No trip right now</p>
                <p className="mt-1 text-sm text-muted">Book a ride or a tour, and it shows up here.</p>
              </div>
            )}
          </Card>

          <section className={card} aria-labelledby="history">
            <h2 id="history" className="mb-4 text-lg font-bold text-ink">Recent history</h2>
            {bookings === undefined ? (
              <p className="text-sm text-muted">Loading…</p>
            ) : history.length === 0 ? (
              <p className="text-sm text-muted">Your finished trips will appear here.</p>
            ) : (
              <ul className="divide-y divide-line">
                {history.map((b) => {
                  const rebook = b.kind === "tour" && b.tour ? `/dashboard/tours?tour=${b.tour._id}` : slugOf.get(b.destinationName) ? `/dashboard/book?to=${slugOf.get(b.destinationName)}` : null;
                  return (
                    <li key={b._id} className="flex flex-wrap items-center gap-3 py-3">
                      <Link href={`/dashboard/bookings/${b._id}`} className="min-w-0 basis-full sm:flex-1 sm:basis-0">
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
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="rounded-[2rem] bg-gradient-to-br from-primary to-accent p-6 text-ink" aria-labelledby="wallet">
            <h2 id="wallet" className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-ink">
              <Wallet size={16} aria-hidden /> Kadao credit
            </h2>
            <p className="mt-3 text-4xl font-extrabold">{credit === undefined ? "…" : pesoExact(credit)}</p>
            <p className="mt-2 text-sm text-ink">Booking fees from cancelled trips come back here and pay your next booking fee first.</p>
          </section>

          <section className={card} aria-labelledby="stays">
            <h2 id="stays" className="mb-4 flex items-center gap-2 text-lg font-bold text-ink">
              <Building2 size={18} className="text-primary" aria-hidden /> Resort requests
            </h2>
            {stays === undefined ? (
              <p className="text-sm text-muted">Loading…</p>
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
          </section>

          <section className={card} aria-labelledby="updates">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="updates" className="flex items-center gap-2 text-lg font-bold text-ink">
                <Bell size={18} className="text-primary" aria-hidden /> Updates {unread > 0 ? <span className="rounded-full bg-primary px-2 text-xs text-white">{unread}</span> : null}
              </h2>
              {unread > 0 ? (
                <button type="button" onClick={() => void markAllRead({})} className="min-h-9 text-xs font-semibold text-primary">
                  Mark all read
                </button>
              ) : null}
            </div>
            {updates === undefined ? (
              <p className="text-sm text-muted">Loading…</p>
            ) : updates.length === 0 ? (
              <p className="text-sm text-muted">No updates yet.</p>
            ) : (
              <ul className="space-y-3">
                {updates.slice(0, 5).map((n) => (
                  <li key={n._id} className={`text-sm ${n.read ? "text-muted" : "text-ink"}`}>
                    <p className="font-semibold">{n.title}</p>
                    <p className="text-xs">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-[2rem] border border-danger/20 bg-danger-soft p-6" aria-labelledby="help">
            <h2 id="help" className="flex items-center gap-2 font-bold text-danger">
              <ShieldAlert size={18} aria-hidden /> Need help on a trip?
            </h2>
            <p className="mt-2 text-sm text-ink">Open your active trip for the SOS button, or call 911 in an emergency.</p>
            <a href="tel:911" className={`${button.danger} mt-4`}>
              Call 911
            </a>
          </section>
        </div>
      </DashboardColumns>
    </div>
  );
}

const LABELS: Record<string, string> = {
  pending_payment: "Waiting for payment",
  offering: "Finding your driver",
  scheduled: "Ride scheduled",
  accepted: "Driver assigned",
  in_progress: "On your trip",
};
const statusLabel = (s: string) => LABELS[s] ?? s;

function QuickAction({ href, icon: Icon, title, body, price, tone }: { href: string; icon: typeof Car; title: string; body: string; price: string | null; tone: "bg-primary" | "bg-accent" }) {
  return (
    <Link href={href} className={`group rounded-[2rem] p-6 shadow-soft transition hover:-translate-y-1 ${tone === "bg-primary" ? "bg-primary text-white" : "bg-accent text-ink"}`}>
      <span className="flex size-12 items-center justify-center rounded-2xl bg-white/90">
        <Icon size={24} className="text-primary" aria-hidden />
      </span>
      <h2 className="mt-5 text-xl font-extrabold">{title}</h2>
      <p className="mt-1 text-sm">{body}</p>
      <p className="mt-4 flex items-center justify-between font-bold">
        {price ?? ""} <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" aria-hidden />
      </p>
    </Link>
  );
}
