"use client";

import { countOf, dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, btn, PageHeader, Pill, Section } from "@/components/ui/console-ui";
import { DashboardColumns, DashboardMetric } from "@/components/ui/dashboard";
import { PageLoading } from "@/components/ui/loading";
import { BarChart, ChartCard, DonutChart } from "@/features/admin/analytics-charts";
import { TakingsCard } from "@/features/business/overview-ui";
import { LoadOlder } from "@/features/tourist/tourist-ui";
import { manilaToday, pesoExact } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

import { useGuestPickup } from "./use-guest-pickup";
import { DataTable, dataColumns, ownerTable, ownerTableHead } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";
import type { FunctionReturnType } from "convex/server";

const pickupCol = dataColumns<FunctionReturnType<typeof api.resorts.confirmedStayPage>["page"][number]>();
const PICKUP_STATUS: Record<string, string> = { offering: "Finding a driver", accepted: "Driver assigned", in_progress: "On the way", completed: "Arrived", cancelled: "Cancelled" };

export function ResortDriverRequests() {
  const today = manilaToday();
  const stays = usePaginatedQuery(api.resorts.confirmedStayPage, {}, { initialNumItems: 15 });
  const { busy: pending, error, reviewPickup } = useGuestPickup(today);
  const [filter, setFilter] = useState("all");
  const columns = useMemo(() => pickupCol.columns([
    pickupCol.accessor("guestFirstName", { header: "Guest", meta: { className: "font-bold" } }),
    pickupCol.accessor((stay) => stay.roomName ?? "Room", { id: "room", header: "Room" }),
    pickupCol.accessor("checkIn", { header: "Check-in", cell: ({ getValue }) => dayText(getValue()) }),
    pickupCol.accessor((stay) => stay.pickupStatus ?? "", {
      id: "pickup", header: "Pick-up status",
      cell: ({ row: { original: stay } }) => stay.pickupBookingId ? <Pill tone="primary">{PICKUP_STATUS[stay.pickupStatus ?? ""] ?? stay.pickupStatus}</Pill> : <span className="text-muted">Not requested</span>,
    }),
    pickupCol.display({
      id: "action", header: "Action",
      cell: ({ row: { original: stay } }) => !stay.pickupBookingId && stay.completedAt === null && !stay.isManual && stay.checkIn === today
        ? <Button type="button" disabled={pending !== null} onClick={() => void reviewPickup(stay._id)}>{pending === stay._id ? "Requesting..." : "Request pick-up"}</Button>
        : <Link className="font-bold text-primary" href={`/resort/bookings#booking-${stay._id}`}>View stay</Link>,
    }),
  ]), [today, pending, reviewPickup]);
  const rows = useMemo(() => stays.results.filter((stay) => filter === "all" || (filter === "requested" ? Boolean(stay.pickupBookingId) : !stay.pickupBookingId)), [stays.results, filter]);
  return <div className="mx-auto max-w-[88rem] space-y-6">
    <PageHeader title="Driver Requests" summary="Manage driver pick-ups for confirmed guests." />
    <Section variant="admin" title="Guest pick-ups" action={<Link href="/resort/bookings" className={btn.outline}>Manage bookings</Link>}>
      <p className="mb-4 text-sm text-muted">Pick-ups are offered to the driver line on the guest&apos;s check-in day. The driver must accept the offer.</p>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <div className="mb-4 max-w-56 text-xs font-semibold text-muted">Show<Select value={filter} onValueChange={setFilter}><SelectTrigger aria-label="Show" className="mt-1 h-10 min-h-10 rounded-xl font-normal"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All loaded stays</SelectItem><SelectItem value="requested">Pick-up requested</SelectItem><SelectItem value="not-requested">No pick-up requested</SelectItem></SelectContent></Select></div>
      {stays.status === "LoadingFirstPage" ? <PageLoading label="Loading stays..." /> : rows.length === 0 ? <p className="py-4 text-sm text-muted">No loaded stays match this filter.</p> : <DataTable label="Guest pick-ups" data={rows} columns={columns} getRowId={(stay) => stay._id}
        complete={stays.status === "Exhausted"} empty="No loaded stays match this filter."
        className={cn(ownerTable, "min-w-[650px]")} headClassName={ownerTableHead} bodyClassName="divide-y divide-line" />}
      <LoadOlder status={stays.status} onLoad={() => stays.loadMore(15)} label="Show older stays" />
    </Section>
  </div>;
}

export function ResortReports() {
  const today = manilaToday();
  const [period, setPeriod] = useState<"day" | "week" | "month" | "year">("week");
  const data = useQuery(api.businessDashboard.resort, { today });
  const reports = useQuery(api.businessDashboard.resortReports, { today });
  if (data === undefined || reports === undefined) return <PageLoading label="Loading reports..." />;
  if (data === null || reports === null) return <p className="rounded-card bg-white p-6 text-sm text-muted">No stay is linked to this account.</p>;
  const occupancy = data.counts.units ? Math.min(100, Math.round(data.counts.staysTonight * 100 / data.counts.units)) : 0;
  const monthLabel = (value: string) => new Intl.DateTimeFormat("en-PH", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${value}-01T00:00:00Z`));
  const peak = reports.months.reduce((best, item) => item.guests > best.guests ? item : best, reports.months[0]!);
  const selectedDays = period === "day" ? reports.days.slice(-1) : period === "week" ? reports.days.slice(-7) : reports.days.filter((day) => day.date.startsWith(today.slice(0, 7)));
  const selectedMonths = reports.months.filter((month) => month.month.startsWith(today.slice(0, 4)) && month.month <= today.slice(0, 7));
  const dayLabel = (date: string) => new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  const selected = period === "year" ? selectedMonths : selectedDays;
  const guests = selected.reduce((total, item) => total + item.guests, 0);
  const stayValue = selected.reduce((total, item) => total + item.completedValue, 0);
  const guestChart = period === "year" ? selectedMonths.map((month) => ({ label: monthLabel(month.month), value: month.guests })) : selectedDays.map((day) => ({ label: dayLabel(day.date), value: day.guests }));
  const bookingChart = period === "year" ? selectedMonths.map((month) => ({ label: monthLabel(month.month), value: month.bookings })) : selectedDays.map((day) => ({ label: dayLabel(day.date), value: day.bookings }));
  const valueChart = period === "year" ? selectedMonths.map((month) => ({ label: monthLabel(month.month), value: month.completedValue })) : selectedDays.map((day) => ({ label: dayLabel(day.date), value: day.completedValue }));
  const periodLabel = { day: "Today", week: "Last 7 days", month: "This month", year: "This year" }[period];
  return <div className="mx-auto max-w-[88rem] space-y-6">
    <PageHeader title="Reports" summary="Track your guests, completed stays, and seasonal booking patterns." />
    {reports.truncated && <p role="status" className="rounded-2xl bg-warning-soft p-4 text-sm text-ink">This report includes the latest 2,000 stays in the selected 12 months. Totals may be incomplete.</p>}
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">Report period</p><Select value={period} onValueChange={(v) => setPeriod(v as typeof period)}><SelectTrigger aria-label="Report period" className="min-h-11 w-auto rounded-xl px-4 font-semibold"><SelectValue /></SelectTrigger><SelectContent align="end"><SelectItem value="day">Today</SelectItem><SelectItem value="week">Last 7 days</SelectItem><SelectItem value="month">This month</SelectItem><SelectItem value="year">This year</SelectItem></SelectContent></Select></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <DashboardMetric label={`Completed stay value - ${periodLabel}`} value={pesoExact(stayValue)} hint="By completion date" />
      <DashboardMetric label={`Guest arrivals - ${periodLabel}`} value={guests} hint="Confirmed stays by check-in date" />
      <DashboardMetric label="Occupancy tonight" value={`${occupancy}%`} hint={`${data.counts.staysTonight} of ${data.counts.units} rooms reserved`} />
    </div>
    <p className="text-xs text-muted">Stay value is the recorded total for completed stays. Cash received at check-in is not verified by Kadao. Guest counts are based on check-in dates.</p>
    <DashboardColumns columns="lg:grid-cols-2">
      <ChartCard title="Guest arrivals" hint={`${periodLabel} - confirmed guests by check-in date.`}><GuestTrend items={guestChart} /></ChartCard>
      <ChartCard title="Completed stay value" hint={`${periodLabel} - recorded stay total by completion date.`}><BarChart items={valueChart} format={pesoExact} /></ChartCard>
      <ChartCard title="Stay arrivals" hint={`${periodLabel} - confirmed bookings by check-in date.`}><BarChart items={bookingChart} /></ChartCard>
      <ChartCard title="Room occupancy tonight" hint="Current availability across your room inventory; independent of the selected period."><DonutChart items={[{ label: "Reserved", value: data.counts.staysTonight }, { label: "Available", value: Math.max(0, data.counts.units - data.counts.staysTonight) }]} /></ChartCard>
    </DashboardColumns>
    <div className="rounded-[2rem] border border-primary/20 bg-primary-soft p-6"><h2 className="text-lg font-bold text-ink">Seasonal insight</h2><p className="mt-2 text-sm text-muted">{peak.guests ? `${monthLabel(peak.month)} had the most confirmed guests in the last 12 months (${countOf(peak.guests, "guest")} across ${peak.bookings} stays).` : "There are no confirmed stays in the last 12 months yet."} {reports.truncated ? "The result is based on the records loaded for this report." : ""}</p></div>
    <DashboardColumns columns="lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><TakingsCard takings={data.takings} done={["stay completed", "stays completed"]} heldHint="Until the stay is completed" /><Section variant="admin" title="Rooms tonight">{data.inventory?.length ? <ul className="divide-y divide-line">{data.inventory.map((room) => <li key={room.id} className="flex items-center justify-between gap-4 py-3 text-sm"><span className="font-bold">{room.name}</span><span className="text-muted">{room.used} of {room.units} reserved</span></li>)}</ul> : <p className="text-sm text-muted">No rooms are available to report.</p>}<Link href="/resort/calendar" className="mt-4 inline-flex font-bold text-primary">View calendar</Link></Section></DashboardColumns>
  </div>;
}

function GuestTrend({ items }: { items: { label: string; value: number }[] }) {
  const top = Math.max(1, ...items.map((item) => item.value));
  const x = (index: number) => items.length > 1 ? 12 + index * 576 / (items.length - 1) : 300;
  const y = (value: number) => 168 - value / top * 152;
  return <div>
    <div className="grid grid-cols-[auto_1fr] gap-2" aria-hidden="true">
      <div className="flex flex-col justify-between py-3 text-xs tabular-nums text-muted"><span>{top}</span><span>0</span></div>
      <svg viewBox="0 0 600 184" preserveAspectRatio="none" className="h-44 w-full sm:h-56">
        {[16, 54, 92, 130, 168].map((line) => <line key={line} x1="12" x2="588" y1={line} y2={line} stroke="var(--color-line)" />)}
        <polyline points={items.map((item, index) => `${x(index)},${y(item.value)}`).join(" ")} fill="none" stroke="var(--color-primary)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        {items.map((item, index) => <circle key={item.label} cx={x(index)} cy={y(item.value)} r="4" fill="var(--color-primary)"><title>{item.label}: {item.value} guests</title></circle>)}
      </svg>
    </div>
    <div className="flex justify-between text-xs text-muted" aria-hidden="true"><span>{items[0]?.label}</span><span>{items.length > 1 ? items.at(-1)?.label : null}</span></div>
    <Collapsible className="mt-4 text-sm"><CollapsibleTrigger className="block w-full text-left cursor-pointer font-semibold text-primary">View arrival counts</CollapsibleTrigger><CollapsibleContent><ul className="mt-2 space-y-1 text-muted">{items.map((item) => <li key={item.label} className="flex justify-between gap-2"><span>{item.label}</span><span>{item.value}</span></li>)}</ul></CollapsibleContent></Collapsible>
  </div>;
}
