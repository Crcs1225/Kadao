"use client";

import { VEHICLE_LABEL, VEHICLE_TYPES } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowRight, Banknote, CalendarCheck, Eye, Newspaper, Plus, Settings, ShieldAlert, TrendingUp, UserCheck, UserPlus, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { btn } from "@/components/ui/console-ui";
import { dashboardCard, DashboardColumns, DashboardHeading, DashboardMetric } from "@/components/ui/dashboard";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { Loading } from "@/components/ui/loading";
import { useConsoleReadiness } from "@/features/auth/console-readiness";
import { cn } from "@/lib/cn";
import { manilaDate, manilaToday, peso } from "@/lib/format";
import { TENANT } from "@/lib/tenant";

import { AdminLoadMore } from "./admin-pagination";
import { ADMIN_PADDING } from "./admin-table";
import { NeedsYouNow } from "./admin-waiting";
import { BookingTrend } from "./analytics-charts";
import { DriverVerificationActions } from "./driver-verification-actions";
import { ReportDetailDialog, type AdminReport } from "./report-detail-dialog";
import { SetupSteps } from "./setup-steps";

const incidentTime = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
const DAY_MS = 86_400_000;
const tile = "size-12 rounded-2xl p-3";
const seeAll = "inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary hover:underline";

const SHORTCUTS = [
  { label: "Invite someone", href: "/admin/users", Icon: UserPlus },
  { label: "Add a stay", href: "/admin/resorts", Icon: Plus },
  { label: "Write a post", href: "/admin/blog", Icon: Newspaper },
  { label: "Settings", href: "/admin/settings", Icon: Settings },
] as const;

type QueueDriver = FunctionReturnType<typeof api.adminDrivers.driverPage>["page"][number];
const queueCol = dataColumns<QueueDriver>();
const QUEUE_COLUMNS = queueCol.columns([
  queueCol.accessor((d) => d.name || d.username, {
    id: "driver", header: "Driver Info",
    cell: ({ row: { original: d } }) => <><span className="font-bold">{d.name || d.username}</span><span className="block text-xs text-muted">{d.plate}</span></>,
  }),
  queueCol.display({ id: "documents", header: "Document Status", cell: () => <span className="inline-flex items-center gap-2 text-xs"><span className="size-2 rounded-full bg-warning" /> Pending review</span> }),
  queueCol.accessor("licenseNo", { header: "License", cell: ({ getValue }) => getValue() || "—" }),
  queueCol.display({ id: "action", header: "Action", meta: { headClassName: "w-40 text-center" }, cell: ({ row: { original: d } }) => <DriverVerificationActions driver={d} /> }),
]);

/** "+12% vs last week", in words for a zero or missing start. */
function Change({ now, before, than }: { now: number; before: number; than: string }) {
  if (before <= 0) return <>{than === "yesterday" ? "None yesterday" : "None the week before"}</>;
  const change = Math.round((now - before) / before * 100);
  return <><span className={change < 0 ? "text-danger" : "text-success"}>{change > 0 ? "+" : ""}{change}%</span> vs {than}</>;
}

export function AdminOverview() {
  const [openedReportId, setOpenedReportId] = useState<AdminReport["_id"] | null>(null);
  const onDate = manilaToday();
  const weekAgo = manilaDate(Date.parse(`${onDate}T12:00:00+08:00`) - 6 * DAY_MS);
  const readiness = useConsoleReadiness();
  const rates = useQuery(api.rideRates.current, { tenantSlug: TENANT });
  const operations = useQuery(api.dispatch.board, readiness?.settingsReady ? { onDate } : "skip");
  const metrics = useQuery(api.lgu.dashboard, { onDate });
  const sales = useQuery(api.sales.summary, { days: 1, onDate });
  const traffic = useQuery(api.traffic.table, { from: weekAgo, to: onDate });
  const { results: rows, status: driverPageStatus, loadMore: loadDrivers } = usePaginatedQuery(api.adminDrivers.driverPage, { status: "pending" }, { initialNumItems: 5 });
  const { results: incidents, status: reportPageStatus } = usePaginatedQuery(api.adminReports.reportPage, { status: "open" }, { initialNumItems: 10 });

  const days = metrics?.bookingsPerDay.map((day) => ({ date: day.date, rides: day.ride, tours: day.tour }));
  const booked = days?.map((day) => day.rides + day.tours);
  const today = booked?.at(-1);
  const weekTotal = booked?.reduce((sum, n) => sum + n, 0);
  const acceptance = metrics?.metrics.acceptedInWindowPct;
  const activeIds = operations ? new Set([...operations.rideLine, ...operations.tourLine, ...operations.onTrip].map((driver) => driver.driverId)) : undefined;
  const capacity = useQuery(api.adminDrivers.driverCapacity, activeIds ? { activeDrivers: [...activeIds] } : "skip") ?? null;
  const views = traffic?.rows.reduce((sum, row) => sum + row.views, 0);
  const viewsBefore = traffic?.rows.reduce((sum, row) => sum + row.previous.views, 0) ?? 0;

  return (
    <div className="space-y-6">
      <NeedsYouNow />
      <SetupSteps />

      <section aria-label="Numbers today" className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
        <DashboardMetric label="Bookings today" value={today?.toLocaleString("en-PH") ?? "—"} hint={today === undefined ? undefined : <Change now={today} before={booked?.at(-2) ?? 0} than="yesterday" />} icon={<CalendarCheck className={cn(tile, "bg-primary-soft text-primary")} aria-hidden="true" />} />
        <DashboardMetric label="Drivers on duty" value={activeIds?.size.toLocaleString("en-PH") ?? "—"} hint={readiness && !readiness.settingsReady ? "Rides are not open yet" : capacity === null ? "Online or on a trip" : `${capacity}% of approved drivers`} icon={<Users className={cn(tile, "bg-accent/25 text-ink")} aria-hidden="true" />} />
        <DashboardMetric label="Offers accepted" value={acceptance == null ? "—" : `${acceptance}%`} hint={acceptance == null ? "No ride offers yet" : "Within the time to answer"} icon={<TrendingUp className={cn(tile, "bg-accent/25 text-ink")} aria-hidden="true" />} />
        <DashboardMetric label="Listing views, 7 days" value={views?.toLocaleString("en-PH") ?? "—"} hint={views === undefined ? undefined : <Change now={views} before={viewsBefore} than="the week before" />} icon={<Eye className={cn(tile, "bg-primary-soft text-primary")} aria-hidden="true" />} />
      </section>

      <DashboardColumns>
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section aria-label="Bookings in the last 7 days" className={cn(dashboardCard, "space-y-4 p-5 sm:p-8")}>
            <DashboardHeading title="Bookings, last 7 days" icon={<CalendarCheck className="text-primary" aria-hidden="true" />} action={<Link href="/admin/analytics" className={seeAll}>Analytics <ArrowRight size={15} aria-hidden="true" /></Link>} />
            {!days ? <Loading label="Loading bookings…" /> : weekTotal === 0
              ? <p className="text-sm text-muted">No ride or tour bookings in the last seven days.</p>
              : <><p className="text-sm text-muted"><b className="text-ink">{weekTotal?.toLocaleString("en-PH")}</b> rides and tours booked.</p><BookingTrend days={days} /></>}
          </section>

          {rows.length ? (
            <section className={cn(dashboardCard, "overflow-hidden")}>
              <div className="border-b border-slate-100 px-5 py-5 sm:px-8">
                <DashboardHeading title="Drivers to verify" icon={<UserCheck className="text-primary" aria-hidden="true" />} action={<Link href="/admin/drivers" className={seeAll}>All drivers <ArrowRight size={15} aria-hidden="true" /></Link>} />
              </div>
              <DataTable label="Drivers to verify" data={rows} columns={QUEUE_COLUMNS} getRowId={(d) => d._id} complete={driverPageStatus === "Exhausted"} className={cn("min-w-[29rem]", ADMIN_PADDING)} empty="No drivers waiting." />
              <AdminLoadMore status={driverPageStatus} loadMore={loadDrivers} label="driver records" />
            </section>
          ) : null}

          <section className={cn(dashboardCard, "overflow-hidden")}>
            <div className="border-b border-slate-100 px-5 py-5 sm:px-8">
              <DashboardHeading title="Ride rates" icon={<Banknote className="text-success" aria-hidden="true" />} action={<Link href="/admin/rates" className={seeAll}>View rates <ArrowRight size={15} aria-hidden="true" /></Link>} />
            </div>
            <div className="space-y-2 px-5 py-5 text-sm sm:px-8">
              {rates ? VEHICLE_TYPES.map((type) => {
                const r = rates.card.vehicles[type];
                return (
                  <p key={type} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">{VEHICLE_LABEL[type]}</span>
                    <span className="text-muted">{r.enabled ? `${peso(r.baseFare)} first ${r.baseKm} km · ${peso(r.perKm)}/km · half day ${peso(r.halfDay.price)} · whole day ${peso(r.wholeDay.price)}` : "Coming soon"}</span>
                  </p>
                );
              }) : <p className="text-muted">Loading rates…</p>}
              <p className="pt-2 text-xs text-muted">Private rides, paid in full online. Only the Super Admin changes rates.</p>
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <section className={cn(dashboardCard, "p-5 sm:p-8")}>
            <DashboardHeading title="Open reports" icon={<ShieldAlert size={20} className={incidents.length ? "text-danger" : "text-muted"} aria-hidden="true" />} action={<Link href="/admin/incidents" className={seeAll}>See all <ArrowRight size={15} aria-hidden="true" /></Link>} />
            <div className="mt-4 space-y-6">
              {incidents.slice(0, 3).map((report) => {
                const dispute = report.category === "overcharging" || report.category === "charge";
                const summary = [
                  dispute && report.reporterFirstName ? `Tourist: ${report.reporterFirstName}` : null,
                  report.driverName ? `Driver: ${report.driverName}` : null,
                  report.serious ? report.text : null,
                ].filter(Boolean).join(" · ");
                return (
                  <article key={report._id} className={`relative border-l-2 pl-6 sm:pl-8 ${report.serious ? "border-danger" : "border-warning"}`}>
                    <span aria-hidden="true" className={`absolute top-0 -left-[5px] size-2 rounded-full ring-4 ring-white ${report.serious ? "bg-danger" : "bg-warning"}`} />
                    <p className={`text-xs font-bold ${report.serious ? "text-danger" : "text-warning"}`}>
                      {report.serious ? "Urgent" : dispute ? "Dispute" : "Open"} · <time dateTime={new Date(report._creationTime).toISOString()}>{incidentTime.format(report._creationTime)}</time>
                    </p>
                    <h3 className="mt-1 text-sm font-bold">{dispute ? "Fare overcharge claim" : report.categoryLabel}</h3>
                    {summary ? <p className="mt-1 break-words text-xs text-muted">{summary}</p> : null}
                    {report.serious ? (
                      <Button type="button" aria-haspopup="dialog" onClick={() => setOpenedReportId(report._id)}
                        className="mt-3 min-h-10 w-full rounded-xl bg-ink text-xs hover:bg-ink/85">
                        Take action
                      </Button>
                    ) : (
                      <Button type="button" aria-haspopup="dialog" onClick={() => setOpenedReportId(report._id)}
                        variant="link" className="mt-3 h-auto min-h-0 gap-1 p-0 text-xs font-bold">
                        View details <ArrowRight size={14} aria-hidden="true" />
                      </Button>
                    )}
                  </article>
                );
              })}
              {!incidents.length ? <p className="text-sm text-muted">{reportPageStatus === "LoadingFirstPage" ? "Loading reports…" : "No open reports."}</p> : null}
            </div>
            {openedReportId ? <ReportDetailDialog reportId={openedReportId} onClose={() => setOpenedReportId(null)} /> : null}
          </section>

          <section aria-label="Sales today" className={cn(dashboardCard, "p-5 sm:p-8")}>
            <DashboardHeading title="Sales today" icon={<Wallet className="text-success" aria-hidden="true" />} action={<Link href="/admin/sales" className={seeAll}>Sales <ArrowRight size={15} aria-hidden="true" /></Link>} />
            {sales === undefined ? <Loading label="Loading sales…" className="mt-4" /> : (
              <dl className="mt-4 divide-y divide-line text-sm">
                {[
                  ["Paid bookings", sales.totals.paidBookings.toLocaleString("en-PH")],
                  ["Booking fees", peso(sales.totals.netFees)],
                  ["Kadao revenue", peso(sales.totals.platformRevenue)],
                  ["Refunded", peso(sales.totals.refunded)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3 py-2.5"><dt className="text-muted">{label}</dt><dd className="font-bold tabular-nums text-ink">{value}</dd></div>
                ))}
              </dl>
            )}
          </section>

          <section aria-label="Shortcuts" className={cn(dashboardCard, "p-5 sm:p-8")}>
            <DashboardHeading title="Shortcuts" />
            <ul className="mt-4 grid grid-cols-2 gap-3">
              {SHORTCUTS.map(({ label, href, Icon }) => (
                <li key={href}>
                  <Link href={href} className={cn(btn.outline, "h-full min-h-20 w-full flex-col gap-2 rounded-2xl px-2 py-3 text-center text-sm")}>
                    <Icon size={20} className="text-primary" aria-hidden="true" />{label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </DashboardColumns>
    </div>
  );
}
