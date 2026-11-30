"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { useState } from "react";

import { btn } from "@/components/ui/console-ui";
import { DashboardMetric } from "@/components/ui/dashboard";
import { manilaToday } from "@/lib/format";

import { BarChart, BookingTrend, ChartCard, count, DonutChart, ProgressRate } from "./analytics-charts";
import { SalesOverview } from "./sales-overview";
import { Loading } from "@/components/ui/loading";

const ranges = [7, 30] as const;
const labels: Record<string, string> = { pending_payment: "Awaiting payment", in_progress: "In progress", no_show: "No-show", urgentOpen: "Urgent and open", expired: "Expired or closed" };
const segments = (counts: Record<string, number>) => Object.entries(counts).map(([key, value]) => ({
  label: labels[key] ?? key.charAt(0).toUpperCase() + key.slice(1),
  value,
}));

export function AdminAnalytics() {
  const [days, setDays] = useState<(typeof ranges)[number]>(7);
  const profile = useQuery(api.me.profile, {});
  const isAdmin = (profile?.activeRole === "admin" || profile?.activeRole === "super_admin") && !profile.suspended;
  const data = useQuery(api.adminAnalytics.summary, isAdmin ? { days, onDate: manilaToday() } : "skip");

  if (profile !== undefined && !isAdmin) return <p className="text-sm text-muted">Sign in as an administrator to view analytics.</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Activity by creation date, Manila time. Verification reflects current status.</p>
        <div role="group" aria-label="Reporting period" className="flex flex-wrap gap-2">
          {ranges.map((range) => (
            <button key={range} type="button" aria-pressed={range === days} className={range === days ? btn.primary : btn.outline}
              onClick={() => setDays(range)}>Last {range} days</button>
          ))}
        </div>
      </div>
      {data ? (
        <>
          {data.limited ? <p role="status" className="rounded-input bg-warning-soft p-3 text-sm text-ink">
            Some charts have partial counts. Each source or status group is capped at {count.format(data.limit)} records.
          </p> : null}
          <section aria-label="Analytics overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <DashboardMetric label="Ride and tour bookings" value={count.format(data.bookingCount)} hint={`Last ${days} days`} />
            <DashboardMetric label="Completed trips" value={count.format(data.trip.completed)} hint="From bookings created in this period" />
            <DashboardMetric label="Approved drivers" value={count.format(data.driverStatus.approved)} hint={`${count.format(data.driverStatus.pending)} pending verification`} />
            <DashboardMetric label="Open safety reports" value={count.format(data.backlog.open)} hint={`${count.format(data.backlog.urgentOpen)} urgent · all dates`} />
          </section>
          <section aria-label="Sales" className="space-y-4">
            <h2 className="text-lg font-bold text-ink">Sales</h2>
            <SalesOverview days={days} compact />
          </section>
          <ChartCard title="Booking trends" hint="Daily ride and tour bookings, including those awaiting payment.">
            <BookingTrend days={data.trend} />
          </ChartCard>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <ChartCard title="Trip outcomes" hint="Current status of bookings created in this period.">
              <DonutChart items={segments(data.trip)} />
            </ChartCard>
            <ChartCard title="Dispatch performance" hint="Acceptance uses accepted and declined responses. Completion excludes unpaid cancellations.">
              <ProgressRate label="Offer acceptance" value={data.acceptance} />
              <ProgressRate label="Trip completion" value={data.completion} />
              <BarChart items={segments(data.responses)} />
            </ChartCard>
            <ChartCard title="Driver verification" hint="Current status across registered drivers.">
              <BarChart items={segments(data.driverStatus)} />
            </ChartCard>
            <ChartCard title="Safety reports" hint="Reports filed in this period. Urgent reports are included in the open count.">
              <BarChart items={segments(data.safety)} />
            </ChartCard>
            <ChartCard title="Resort permit status" hint="Current verification across listed resorts.">
              <DonutChart items={segments(data.permit)} />
            </ChartCard>
            <ChartCard title="Guide verification" hint={`${count.format(data.validGuides)} approved guides have a valid certificate.`}>
              <BarChart items={segments(data.guideStatus)} />
            </ChartCard>
            <ChartCard title="Resort requests" hint="Reservation requests and inquiries created in this period.">
              <BarChart items={segments(data.resortRequests)} />
            </ChartCard>
            <ChartCard title="Guide requests" hint="Guide bookings requested in this period, by current status.">
              <BarChart items={segments(data.guideRequests)} />
            </ChartCard>
            <ChartCard title="Trip ratings" hint={data.averageRating === null ? "No trip ratings submitted in this period." : `${data.averageRating.toFixed(1)} out of 5 on average`}>
              <BarChart items={data.ratingCounts.map(({ rating, count: value }) => ({ label: `${rating} ${rating === 1 ? "star" : "stars"}`, value }))} />
            </ChartCard>
          </div>
        </>
      ) : <Loading label="Loading analytics…" />}
    </div>
  );
}
