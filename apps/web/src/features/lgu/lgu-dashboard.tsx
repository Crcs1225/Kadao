"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";

import { PageHeader, Pill, Section } from "@/components/ui/console-ui";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday, peso } from "@/lib/format";

/** D-11: read-only LGU view. No tourist names or contact details reach this page. */
export function LguDashboard() {
  const d = useQuery(api.lgu.dashboard, { onDate: manilaToday() });
  if (d === undefined) return <p className="text-muted">Loading…</p>;
  const m = d.metrics;
  const maxDay = Math.max(1, ...d.bookingsPerDay.map((x) => x.ride + x.tour));
  const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title={`LGU view · ${d.tenantName}`} summary="Read-only. Approved fares, resort permits, incidents and pilot metrics. Tourist names and contacts are never shown." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Offers accepted in window" value={pct(m.acceptedInWindowPct)} hint={`${m.offersAnswered} offers answered`} />
        <Metric label="Trips completed" value={pct(m.completionPct)} hint={`of ${m.bookingsFinished} finished bookings`} />
        <Metric label="Average rating" value={m.averageRating === null ? "—" : `${m.averageRating} ★`} hint={`${m.ratings} ratings`} />
        <Metric label="Open reports" value={String(d.incidents.openReports)} hint={`${d.incidents.seriousReports} serious · ${d.incidents.sosLast30Days} SOS in 30 days`} />
      </div>

      <Section title="Bookings per day (last 7 days)">
        <div className="flex h-40 items-end gap-3" role="img" aria-label="Paid bookings per day, rides and tours">
          {d.bookingsPerDay.map((day) => (
            <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-xs font-bold text-ink">{day.ride + day.tour || ""}</span>
              <div className="flex w-full max-w-12 flex-col-reverse overflow-hidden rounded-t-input" style={{ height: `${((day.ride + day.tour) / maxDay) * 100}%`, minHeight: day.ride + day.tour ? 4 : 0 }}>
                <div className="bg-primary" style={{ flex: day.ride }} title={`${day.ride} rides`} />
                <div className="bg-accent" style={{ flex: day.tour }} title={`${day.tour} tours`} />
              </div>
              <span className="text-[10px] text-muted">{day.date.slice(5)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary" /> Rides</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-accent" /> Tours</span>
        </div>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Fare table in force">
          {d.fareTable ? (
            <>
              <p className="mb-2 text-sm text-muted">
                Version {d.fareTable.version} · from {d.fareTable.effectiveFrom} · approval <b>{d.fareTable.approvalRef}</b>
              </p>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-line">
                  {d.fareTable.entries.map((e) => (
                    <tr key={e.destinationId}>
                      <td className="py-1.5">{e.destinationName}</td>
                      <td className="text-right font-semibold">{peso(e.fare)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.settings ? (
                <p className="mt-3 text-xs text-muted">
                  Settings v{d.settings.version}: booking fee {peso(d.settings.bookingFee)} ({peso(d.settings.driverShare)} to the driver) · tour service fee {peso(d.settings.tourServiceFee)}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">No approved fare table is in force.</p>
          )}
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
                    {r.permitExpiresOn ? <span className="text-xs text-muted"> · permit until {r.permitExpiresOn}</span> : null}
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
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-muted">
              <tr>
                <th className="py-1">Date</th>
                <th>Category</th>
                <th>Driver plate</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.incidents.recent.map((r, i) => (
                <tr key={i}>
                  <td className="py-1.5">{r.date}</td>
                  <td>
                    {r.category} {r.serious ? <Pill tone="danger">serious</Pill> : null}
                  </td>
                  <td>{r.plate}</td>
                  <td>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-card border border-line bg-white p-4 shadow-soft">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-3xl font-extrabold text-ink">{value}</p>
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}
