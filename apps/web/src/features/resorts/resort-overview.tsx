"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { BedDouble, BellRing, CarFront, DoorOpen } from "lucide-react";
import Link from "next/link";

import { PageLoading } from "@/components/ui/loading";
import { Pill } from "@/components/ui/console-ui";
import { ListCard, MetricLink, SetupChecklist, TakingsCard } from "@/features/business/overview-ui";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday } from "@/lib/format";

const SETUP_LINKS = { permit: "/resort/listing", photos: "/resort/listing", rooms: "/resort/rooms", location: "/resort/listing", deposit: "/resort/listing" };
const shortDate = (date: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** The resort dashboard's first page: who needs an answer, who arrives, rooms filled tonight and online takings. */
export function ResortOverview() {
  const today = manilaToday();
  const d = useQuery(api.businessDashboard.resort, { today });
  if (d === undefined) return <PageLoading label="Loading your stay…" />;
  if (d === null) {
    return <p className="rounded-card bg-white p-6 text-sm text-muted shadow-soft">No stay is linked to this account yet. Ask the Kadao admin to add your listing.</p>;
  }
  const c = d.counts;
  const tier = TIER_PILL[d.resort.tier];
  const occupancy = c.units ? Math.min(100, Math.round((c.staysTonight / c.units) * 100)) : 0;
  return (
    <div className="mx-auto max-w-[88rem] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primary">Resort dashboard</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{d.resort.name}</h1>
        </div>
        <Pill tone={tier.tone}>{tier.label}</Pill>
      </header>

      <section aria-label="Today" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricLink href="/resort/bookings" label="Waiting for your answer" value={c.needsReply} hint="Requests and inquiries" icon={<BellRing size={18} aria-hidden />} tone="bg-warning-soft text-warning" urgent={c.needsReply > 0} />
        <MetricLink href="/resort/bookings" label="Arrivals today" value={c.arrivalsToday} hint={`${c.departuresToday} checking out today`} icon={<DoorOpen size={18} aria-hidden />} tone="bg-primary-soft text-primary" />
        <MetricLink href="/resort/rooms" label="Rooms filled tonight" value={`${c.staysTonight}/${c.units}`} hint={`${occupancy}% of your rooms`} icon={<BedDouble size={18} aria-hidden />} tone="bg-success-soft text-success" />
        <MetricLink href="/resort/bookings" label="TODA pick-ups under way" value={c.activePickups} hint="Driver going to your guest" icon={<CarFront size={18} aria-hidden />} tone="bg-accent/30 text-ink" />
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <ListCard title="Needs your answer" href="/resort/bookings" linkLabel="All bookings" empty={d.needsReply.length ? null : "Nothing waiting. New requests and inquiries appear here."}>
            {d.needsReply.map((b) => (
              <li key={b._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <b>{b.guestFirstName}</b> · {b.kind === "inquiry" ? "Question" : b.roomName ?? "Room"}
                  <span className="block text-muted">{shortDate(b.checkIn)} → {shortDate(b.checkOut)}{b.guests ? ` · ${b.guests} guests` : ""}</span>
                </span>
                <Pill tone={b.kind === "inquiry" ? "primary" : "warning"}>{b.kind === "inquiry" ? "Reply" : "Confirm or decline"}</Pill>
              </li>
            ))}
          </ListCard>
          <TakingsCard takings={d.takings} done={["stay completed", "stays completed"]} heldHint="Until the stay is completed" />
        </div>
        <div className="min-w-0 space-y-5">
          <section aria-label="Rooms filled tonight" className="rounded-[2rem] bg-linear-to-br from-primary to-accent p-5 text-white shadow-cta">
            <p className="text-sm font-semibold opacity-90">Tonight</p>
            <p className="mt-1 text-4xl font-extrabold tabular-nums">{occupancy}%</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/30" aria-hidden>
              <div className="h-full rounded-full bg-white transition-all duration-700" style={{ width: `${occupancy}%` }} />
            </div>
            <p className="mt-2 text-sm opacity-90">{c.staysTonight} of {c.units} rooms have a confirmed guest.</p>
          </section>
          <SetupChecklist items={d.setup} links={SETUP_LINKS} />
          <ListCard title="Next arrivals" href="/resort/bookings" linkLabel="All stays" empty={d.arrivals.length ? null : "No confirmed arrivals yet."}>
            {d.arrivals.map((a) => (
              <li key={a._id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><b>{shortDate(a.checkIn)}</b> · {a.guestFirstName} · {a.roomName ?? "Room"}</span>
                <Pill tone={a.depositPaid ? "success" : "neutral"}>{a.depositPaid ? "Deposit paid" : "No online deposit"}</Pill>
              </li>
            ))}
          </ListCard>
          <nav aria-label="Shortcuts" className="grid grid-cols-2 gap-2 text-sm font-semibold">
            {[["Rooms & offers", "/resort/rooms"], ["Listing", "/resort/listing"], ["Bookings", "/resort/bookings"], ["Public page", `/resorts/${d.resort._id}`]].map(([label, href]) => (
              <Link key={href} href={href} className="flex min-h-11 items-center justify-center rounded-2xl border border-line bg-white px-3 text-center text-ink transition hover:border-primary hover:text-primary">{label}</Link>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
