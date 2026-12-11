import { useConsoleReadiness } from "@/features/auth/console-readiness";
import { api } from "@kadao/backend/api";
import { usePaginatedQuery, useQuery } from "convex/react";
import { ArrowRight, Banknote, CalendarCheck, Settings, ShieldAlert, TrendingUp, UserCheck, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { dashboardCard, DashboardColumns, DashboardHeading, DashboardMetric } from "@/components/ui/dashboard";
import { cn } from "@/lib/cn";
import { manilaToday, peso } from "@/lib/format";
import { VEHICLE_LABEL, VEHICLE_TYPES } from "@kadao/core";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { DriverVerificationActions } from "./driver-verification-actions";
import { ReportDetailDialog, type AdminReport } from "./report-detail-dialog";
import { Loading } from "@/components/ui/loading";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

type Section = "Driver Queue" | "Ride Rates" | "Incidents" | "Settings";
const action = "inline-flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-bold text-primary hover:bg-primary-soft";
const incidentTime = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit", hour12: true });

const quickControls = [
  { label: "Drivers", section: "Driver Queue", Icon: UserCheck, tone: "bg-primary-soft text-primary hover:bg-primary/20" },
  { label: "Incidents", section: "Incidents", Icon: ShieldAlert, tone: "bg-pink/45 text-danger hover:bg-pink/65" },
  { label: "Rates", section: "Ride Rates", Icon: Banknote, tone: "bg-accent/25 text-ink hover:bg-accent/40" },
  { label: "Settings", section: "Settings", Icon: Settings, tone: "bg-slate-50 text-muted hover:bg-slate-100" },
] as const;

export function AdminOverview({ openSection, search }: { openSection: (section: Section) => void; search: string }) {
  const [openedReportId, setOpenedReportId] = useState<AdminReport["_id"] | null>(null);
  const onDate = manilaToday();
  const rates = useQuery(api.rideRates.current, { tenantSlug: "bolinao" });
  const readiness = useConsoleReadiness();
  const operations = useQuery(api.dispatch.board, readiness?.settingsReady ? { onDate } : "skip");
  const metrics = useQuery(api.lgu.dashboard, readiness?.settingsReady ? { onDate } : "skip");
  const sales = useQuery(api.sales.summary, { days: 1, onDate });
  const today = metrics?.bookingsPerDay.find((day) => day.date === onDate);
  const yesterday = metrics?.bookingsPerDay.at(-2);
  const todayBookings = today ? today.ride + today.tour : undefined;
  const previousBookings = yesterday ? yesterday.ride + yesterday.tour : 0;
  const bookingChange = todayBookings !== undefined && previousBookings > 0
    ? Math.round((todayBookings - previousBookings) / previousBookings * 100)
    : null;
  const weekTotal = metrics?.bookingsPerDay.reduce((sum, day) => sum + day.ride + day.tour, 0);
  const acceptance = metrics?.metrics.acceptedInWindowPct;
  const query = search.trim().toLowerCase();
  const { results: rows, status: driverPageStatus, loadMore: loadDrivers } = usePaginatedQuery(api.admin.driverPage, {
    status: "pending", search: query || undefined,
  }, { initialNumItems: 5 });
  const { results: incidents, status: reportPageStatus, loadMore: loadReports } = usePaginatedQuery(api.admin.reportPage, {
    status: "open", search: query || undefined,
  }, { initialNumItems: 10 });
  const activeIds = operations ? new Set([...operations.rideLine, ...operations.tourLine, ...operations.onTrip].map((driver) => driver.driverId)) : undefined;
  const capacity = useQuery(api.admin.driverCapacity, activeIds ? { activeDrivers: [...activeIds] } : "skip") ?? null;
  const todayShare = weekTotal && today ? Math.round((today.ride + today.tour) / weekTotal * 100) : null;

  return (
    <div className="space-y-8">
      {readiness && !readiness.settingsReady && <p role="status" className="rounded-card bg-white p-4 text-sm text-muted">Some metrics will appear after operations setup.</p>}
      <section aria-label="Operational metrics" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetric label="Total Bookings Today" value={todayBookings?.toLocaleString("en-PH") ?? "—"} caption={bookingChange === null ? "Manila time" : <><span className={bookingChange < 0 ? "text-danger" : "text-success"}>{bookingChange < 0 ? "↓" : bookingChange > 0 ? "↑" : ""}{Math.abs(bookingChange)}%</span> vs yesterday</>} icon={<CalendarCheck className="size-12 rounded-2xl bg-primary-soft p-3 text-primary" />} />
        <DashboardMetric label="Active Drivers Online" value={activeIds?.size.toLocaleString("en-PH") ?? "—"} caption={capacity === null ? "On duty" : `${capacity}% of approved`} icon={<Users className="size-12 rounded-2xl bg-accent/25 p-3 text-ink" />} />
        <DashboardMetric label="Booking Acceptance" value={acceptance == null ? "—" : `${acceptance}%`} caption="Within offer window" icon={<TrendingUp className="size-12 rounded-2xl bg-pink/40 p-3 text-ink" />} />
        <DashboardMetric label="Current Booking Fee" value={metrics?.settings ? peso(metrics.settings.bookingFee) : "—"} caption="Per ride" icon={<Banknote className="size-12 rounded-2xl bg-success-soft p-3 text-success" />} />
      </section>

      <DashboardColumns>
        <div className="min-w-0 space-y-8 lg:col-span-2">
          <section className={`${dashboardCard} overflow-hidden`}>
            <div className="border-b border-slate-100 px-5 py-5 sm:px-8">
              <DashboardHeading title="Driver Verification Queue" icon={<UserCheck className="text-primary" />} action={<button type="button" className={action} onClick={() => openSection("Driver Queue")}>View All Queue</button>} />
            </div>
            <AdminTable label="Driver verification queue" className="min-w-[29rem]">
                <TableHeader className={adminTableHeader}><TableRow><TableHead scope="col" className="px-5 py-4 sm:px-8">Driver Info</TableHead><TableHead scope="col" className="px-4 py-4">Document Status</TableHead><TableHead scope="col" className="px-4 py-4">License</TableHead><TableHead scope="col" className="w-40 px-4 py-4 text-center">Action</TableHead></TableRow></TableHeader>
                <TableBody className={adminTableRows}>
                  {rows?.map((driver) => (
                    <TableRow key={driver._id} className="hover:bg-slate-50">
                      <TableCell className="px-5 py-4 sm:px-8"><span className="font-bold">{driver.name || driver.username}</span><span className="block text-xs text-muted">{driver.plate}</span></TableCell>
                      <TableCell className="px-4 py-4"><span className="inline-flex items-center gap-2 text-xs"><span className="size-2 rounded-full bg-warning" /> Pending review</span></TableCell>
                      <TableCell className="px-4 py-4">{driver.licenseNo || "—"}</TableCell>
                      <TableCell className="px-4 py-4"><DriverVerificationActions driver={driver} /></TableCell>
                    </TableRow>
                  ))}
                  {!rows.length ? <TableRow><TableCell colSpan={4} className="px-5 py-7 text-muted sm:px-8">{driverPageStatus === "LoadingFirstPage" ? "Loading verification queue…" : driverPageStatus === "Exhausted" ? "No matching drivers awaiting verification." : "No matches in the records checked so far."}</TableCell></TableRow> : null}
                </TableBody>
              </AdminTable>
            <AdminLoadMore status={driverPageStatus} loadMore={loadDrivers} label="driver records" searching={Boolean(query)} />
          </section>

          <section className={`${dashboardCard} overflow-hidden`}>
            <div className="border-b border-slate-100 px-5 py-5 sm:px-8">
              <DashboardHeading title="Ride rates" icon={<Banknote className="text-success" />} action={<Button type="button" onClick={() => openSection("Ride Rates")}>View rates</Button>} />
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

        <div className="space-y-8">
          <section className={cn(dashboardCard, "rounded-[2.5rem] p-6 sm:p-8")}>
            <DashboardHeading title="Recent Incidents" icon={<ShieldAlert size={17} className="text-danger" aria-hidden="true" />} />
            <div className="mt-6 space-y-6">
              {incidents?.slice(0, 3).map((report) => {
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
                      {report.serious ? "URGENT" : dispute ? "DISPUTE" : "OPEN"} · <time dateTime={new Date(report._creationTime).toISOString()}>{incidentTime.format(report._creationTime)}</time>
                    </p>
                    <h3 className="mt-1 text-sm font-bold">{dispute ? "Fare Overcharge Claim" : report.categoryLabel}</h3>
                    {summary ? <p className="mt-1 break-words text-xs text-muted">{summary}</p> : null}
                    {report.serious ? (
                      <button type="button" aria-haspopup="dialog" onClick={() => setOpenedReportId(report._id)}
                        className="mt-3 flex min-h-10 w-full items-center justify-center rounded-xl bg-ink px-4 py-2 text-xs font-bold text-white hover:bg-ink/85">
                        Take Action
                      </button>
                    ) : (
                      <button type="button" aria-haspopup="dialog" onClick={() => setOpenedReportId(report._id)}
                        className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
                        View Details <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </article>
                );
              })}
              {!incidents.length ? <p className="text-sm text-muted">{reportPageStatus === "LoadingFirstPage" ? "Loading incident reports…" : reportPageStatus === "Exhausted" ? "No matching open reports." : "No matches in the records checked so far."}</p> : null}
            </div>
            {query && incidents.length < 3 ? <AdminLoadMore status={reportPageStatus} loadMore={loadReports} label="reports" searching /> : null}
            <button type="button" className="mt-6 w-full rounded-2xl bg-slate-50 py-3 text-sm font-bold text-ink hover:bg-primary-soft" onClick={() => openSection("Incidents")}>View All Incidents</button>
            {openedReportId ? <ReportDetailDialog reportId={openedReportId} onClose={() => setOpenedReportId(null)} /> : null}
          </section>

          <section aria-label="Sales today" className={`${dashboardCard} p-6 sm:p-8`}>
            <DashboardHeading title="Sales Today" icon={<Wallet className="text-success" aria-hidden="true" />} />
            {sales === undefined ? <Loading label="Loading sales…" className="mt-4" /> : (
              <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-2xl bg-slate-50 p-4"><dt className="text-muted">Net booking fees</dt><dd className="mt-1 text-xl font-bold tabular-nums text-ink">{peso(sales.totals.netFees)}</dd></div>
                <div className="rounded-2xl bg-success-soft p-4"><dt className="text-muted">Kadao revenue</dt><dd className="mt-1 text-xl font-bold tabular-nums text-ink">{peso(sales.totals.platformRevenue)}</dd></div>
                <div className="col-span-2 text-xs text-muted">{sales.totals.paidBookings.toLocaleString("en-PH")} paid bookings · {peso(sales.totals.refunded)} refunded · {peso(sales.totals.pendingFees)} on open trips</div>
              </dl>
            )}
            <Link href="/admin/sales" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-primary underline underline-offset-4">View sales <ArrowRight size={15} aria-hidden="true" /></Link>
          </section>

          <section className="rounded-[2.5rem] bg-gradient-to-br from-primary to-accent p-6 text-ink shadow-cta sm:p-8">
            <h2 className="text-lg font-bold">Weekly Insight</h2>
            <p className="mt-3 text-sm">
              {weekTotal == null ? "Loading booking activity…" : `${weekTotal.toLocaleString("en-PH")} bookings in the last seven days.`}
              {todayShare !== null ? ` Today accounts for ${todayShare}% of that activity.` : null}
            </p>
            {capacity !== null ? (
              <>
                <div role="progressbar" aria-label="Approved drivers on duty or on a trip" aria-valuenow={capacity} className="mt-5 h-2 overflow-hidden rounded-full bg-white/40">
                  <div className="h-full rounded-full bg-white" style={{ width: `${capacity}%` }} />
                </div>
                <p className="mt-2 text-xs font-bold">Platform capacity: {capacity}% of approved drivers active</p>
              </>
            ) : null}
            <Link href="/admin/analytics" className="mt-4 inline-flex items-center gap-2 text-sm font-bold underline underline-offset-4">View analytics <ArrowRight size={15} /></Link>
          </section>

          <section className={`${dashboardCard}  p-6 sm:p-8`}>
            <DashboardHeading title="Quick Controls" />
            <div className="mt-5 grid grid-cols-2 gap-3">
              {quickControls.map(({ label, section, Icon, tone }) => (
                <button key={section} type="button" className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl px-3 py-4 text-center text-[10px] font-bold uppercase ${tone}`} onClick={() => openSection(section)}>
                  <Icon size={22} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </section>
        </div>
      </DashboardColumns>
    </div>
  );
}
