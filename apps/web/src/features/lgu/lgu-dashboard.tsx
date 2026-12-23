"use client";

import { ConsoleSetupGate } from "@/features/auth/console-readiness";
import { api } from "@kadao/backend/api";
import { dayText, VEHICLE_LABEL, VEHICLE_TYPES } from "@kadao/core";
import { useQuery } from "convex/react";

import { PageHeader, Pill, Section } from "@/components/ui/console-ui";
import { DashboardMetric as Metric } from "@/components/ui/dashboard";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday, peso } from "@/lib/format";
import { PageLoading } from "@/components/ui/loading";

import { LguApprovals } from "./lgu-approvals";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import type { FunctionReturnType } from "convex/server";

/** D-11: read-only LGU view. No tourist names or contact details reach this page. */
type Lgu = FunctionReturnType<typeof api.lgu.dashboard>;
type RateRow = { type: (typeof VEHICLE_TYPES)[number] } & Lgu["rideRates"]["card"]["vehicles"][(typeof VEHICLE_TYPES)[number]];
const rateCol = dataColumns<RateRow>();
const RATE_COLUMNS = rateCol.columns([
  rateCol.accessor((r) => VEHICLE_LABEL[r.type], { id: "vehicle", header: "Vehicle", cell: ({ row: { original: r }, getValue }) => <>{getValue()} {r.enabled ? null : <Pill>coming soon</Pill>}</> }),
  rateCol.accessor("baseFare", { header: "Base fare", meta: { className: "font-semibold" }, cell: ({ row: { original: r } }) => <>{peso(r.baseFare)} <span className="font-normal text-muted">first {r.baseKm} km</span></> }),
  rateCol.accessor("perKm", { header: "Per km", meta: { className: "font-semibold" }, cell: ({ getValue }) => peso(getValue()) }),
  rateCol.accessor("minimumFare", { header: "Minimum", meta: { className: "font-semibold" }, cell: ({ getValue }) => peso(getValue()) }),
]);
const incidentCol = dataColumns<Lgu["incidents"]["recent"][number]>();
const INCIDENT_COLUMNS = incidentCol.columns([
  incidentCol.accessor("date", { header: "Date", cell: ({ getValue }) => dayText(getValue(), true) }),
  incidentCol.accessor("category", { header: "Category", cell: ({ row: { original: r } }) => <>{r.category} {r.serious ? <Pill tone="danger">serious</Pill> : null}</> }),
  incidentCol.accessor("plate", { header: "Driver plate" }),
  incidentCol.accessor("status", { header: "Status", cell: ({ getValue }) => <Pill tone={getValue() === "open" ? "warning" : "neutral"}>{getValue().charAt(0).toUpperCase() + getValue().slice(1).replaceAll("_", " ")}</Pill> }),
]);

export function LguDashboard() {
  return (
    <div className="mx-auto max-w-[88rem] space-y-5">
      <PageHeader title="LGU dashboard" summary="Bookings, safety reports, permits, ride rates and Kadao's fees. You can ask for a fee change." />
      <ConsoleSetupGate><LguMetrics /></ConsoleSetupGate>
      <div className="grid items-start gap-5 lg:grid-cols-2"><LguApprovals /></div>
    </div>
  );
}

function LguMetrics() {
  const d = useQuery(api.lgu.dashboard, { onDate: manilaToday() });
  if (d === undefined) return <PageLoading />;
  const m = d.metrics;
  const maxDay = Math.max(1, ...d.bookingsPerDay.map((x) => x.ride + x.tour));
  const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Offers accepted in time" value={pct(m.acceptedInWindowPct)} hint={`${m.offersAnswered} offers answered`} />
        <Metric label="Trips completed" value={pct(m.completionPct)} hint={`of ${m.bookingsFinished} finished bookings`} />
        <Metric label="Average rating" value={m.averageRating === null ? "—" : `${m.averageRating} ★`} hint={`${m.ratings} ratings`} />
        <Metric label="Open reports" value={String(d.incidents.openReports)} hint={`${d.incidents.seriousReports} serious · ${d.incidents.sosLast30Days} SOS in 30 days`} />
      </div>

      <Section title="Bookings per day, last 7 days">
        <div className="flex h-40 items-end gap-1.5 sm:gap-3" role="img" aria-label="Paid bookings per day, rides and tours">
          {d.bookingsPerDay.map((day) => (
            <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-xs font-bold text-ink">{day.ride + day.tour || ""}</span>
              <div className="flex w-full max-w-12 flex-col-reverse overflow-hidden rounded-t-input" style={{ height: `${((day.ride + day.tour) / maxDay) * 100}%`, minHeight: day.ride + day.tour ? 4 : 0 }}>
                <div className="bg-primary" style={{ flex: day.ride }} title={`${day.ride} rides`} />
                <div className="bg-accent" style={{ flex: day.tour }} title={`${day.tour} tours`} />
              </div>
              <span className="whitespace-nowrap text-xs text-muted"><span className="max-sm:sr-only">{dayText(day.date).split(" ")[0]} </span>{Number(day.date.slice(8))}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary" /> Rides</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-accent" /> Tours</span>
        </div>
      </Section>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section title="Ride rates in force">
          <p className="mb-2 text-sm text-muted">
            {d.rideRates.version ? `Version ${d.rideRates.version}, published by Kadao.` : "Starting prices (no rate card published yet)."} Booked rides keep the price they were booked at.
          </p>
          <DataTable label="Ride rates" data={VEHICLE_TYPES.map((type) => ({ type, ...d.rideRates.card.vehicles[type] }))} columns={RATE_COLUMNS} getRowId={(r) => r.type} empty="No rates."
            className="w-full min-w-[32rem] [&_td]:py-1.5" headClassName="text-left text-xs text-muted" bodyClassName="divide-y divide-line" />
          {d.settings ? (
            <p className="mt-3 text-xs text-muted">
              Kadao fees: ride {peso(d.settings.bookingFee)} ({peso(d.settings.driverShare)} to the driver) · tour {peso(d.settings.tourServiceFee)} · restaurant pre-order {peso(d.settings.restaurantOrderFee)} · event deposit {peso(d.settings.eventFee)} · stay deposit {peso(d.settings.stayFee)} · local guide {peso(d.settings.guideFee)}
            </p>
          ) : null}
        </Section>

        <Section title="Resorts by permit status">
          {(["verified", "pending", "unverified"] as const).map((tier) => (
            <div key={tier} className="mb-3">
              <div className="mb-1 flex items-center gap-2">
                <Pill tone={TIER_PILL[tier].tone}>{TIER_PILL[tier].label}</Pill>
                <span className="text-xs text-muted">{d.resorts[tier].length}</span>
              </div>
              <ul className="text-sm">
                {d.resorts[tier].map((r) => (
                  <li key={r.name}>
                    {r.name}
                    {r.permitExpiresOn ? <span className="text-xs text-muted"> · permit until {dayText(r.permitExpiresOn, true)}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Section>
      </div>

      <Section title="Incident log" count={d.incidents.recent.length}>
        {d.incidents.recent.length === 0 ? (
          <p className="text-sm text-muted">No reports.</p>
        ) : (
          <DataTable label="Incident log" data={d.incidents.recent} columns={INCIDENT_COLUMNS} getRowId={(r, i) => `${i}-${r.date}`} empty="No reports."
            className="w-full min-w-[28rem] [&_td]:py-1.5" headClassName="text-xs text-muted" bodyClassName="divide-y divide-line" />
        )}
      </Section>
    </div>
  );
}
