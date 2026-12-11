import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { DashboardHeading } from "@/components/ui/dashboard";

import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export const count = new Intl.NumberFormat("en-PH");
const colors = ["var(--color-primary)", "var(--color-accent)", "var(--color-warning)", "var(--color-danger)", "var(--color-success)", "var(--color-pink)", "var(--color-muted)"];
const color = (index: number) => colors[index % colors.length]!;

export type Segment = { label: string; value: number };
type Day = { date: string; rides: number; tours: number };

export function ChartCard({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card as="section" aria-label={title} className="space-y-5 p-5 sm:p-6">
      <div>
        <DashboardHeading title={title} />
        {hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
      </div>
      {children}
    </Card>
  );
}

export function BookingTrend({ days }: { days: Day[] }) {
  const top = Math.max(1, ...days.flatMap((day) => [day.rides, day.tours]));
  const line = (key: "rides" | "tours") => days.map((day, index) => `${12 + index / (days.length - 1) * 576},${168 - day[key] / top * 152}`).join(" ");

  return (
    <>
      <div className="flex gap-4 text-sm text-muted" aria-hidden="true">
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-primary" />Rides</span>
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-accent" />Tours</span>
      </div>
      <div aria-hidden="true" className="grid grid-cols-[auto_1fr] items-stretch gap-2">
        <div className="flex flex-col justify-between py-3 text-right text-xs tabular-nums text-muted sm:py-4">
          <span>{count.format(top)}</span><span>0</span>
        </div>
        <svg viewBox="0 0 600 184" className="h-44 w-full sm:h-56" preserveAspectRatio="none">
          {[16, 54, 92, 130, 168].map((y) => <line key={y} x1="12" x2="588" y1={y} y2={y} stroke="var(--color-line)" />)}
          <polyline points={line("rides")} fill="none" stroke={color(0)} strokeWidth="3" vectorEffect="non-scaling-stroke" />
          <polyline points={line("tours")} fill="none" stroke={color(1)} strokeWidth="3" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className="flex justify-between text-xs text-muted" aria-hidden="true">
        <span>{days[0]?.date}</span><span>{days.at(-1)?.date}</span>
      </div>
      <Collapsible className="rounded-input border border-line">
        <CollapsibleTrigger className="block w-full text-left cursor-pointer rounded-input px-4 py-3 text-sm font-semibold hover:bg-slate-50">Daily booking counts</CollapsibleTrigger>
        <CollapsibleContent><div className="overflow-hidden rounded-b-input border-t border-line">
          <AdminTable label="Daily booking counts" className="tabular-nums">
            <TableHeader className={adminTableHeader}>
              <TableRow>
                <TableHead scope="col" className="px-4 py-3">Date</TableHead>
                <TableHead scope="col" className="w-1/4 px-4 py-3 text-right">Rides</TableHead>
                <TableHead scope="col" className="w-1/4 px-4 py-3 text-right">Tours</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={adminTableRows}>
              {days.map((day) => (
                <TableRow key={day.date} className="hover:bg-slate-50">
                  <TableHead scope="row" className="whitespace-nowrap px-4 py-3 text-left font-semibold"><time dateTime={day.date}>{day.date}</time></TableHead>
                  <TableCell className="px-4 py-3 text-right">{count.format(day.rides)}</TableCell>
                  <TableCell className="px-4 py-3 text-right">{count.format(day.tours)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </AdminTable>
        </div></CollapsibleContent>
      </Collapsible>
    </>
  );
}

/** Charts show counts by default; pass `format` (for example `peso`) for money in centavos. */
type Format = (value: number) => string;
const formatCount: Format = (value) => count.format(value);

export function DonutChart({ items, format = formatCount }: { items: Segment[]; format?: Format }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (!total) return <p className="text-sm text-muted">No records in this view.</p>;
  const stops = items.map(({ value }, index) => {
    const before = items.slice(0, index).reduce((sum, item) => sum + item.value, 0);
    return `${color(index)} ${before / total * 100}% ${(before + value) / total * 100}%`;
  });

  return (
    <div className="flex flex-wrap items-center gap-5">
      <div aria-hidden="true" className="grid size-32 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${stops.join(", ")})` }}>
        <div className="grid size-24 place-items-center rounded-full bg-white px-1 text-center text-lg font-bold tabular-nums">{format(total)}</div>
      </div>
      <ul className="min-w-36 flex-1 space-y-2 text-sm">
        {items.map(({ label, value }, index) => (
          <li key={label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color(index) }} aria-hidden="true" />
            <span className="flex-1">{label}</span><span className="font-semibold tabular-nums">{format(value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BarChart({ items, format = formatCount }: { items: Segment[]; format?: Format }) {
  const peak = Math.max(1, ...items.map(({ value }) => value));
  const step = Math.ceil(peak / 2);
  const max = step * 2;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Column chart">
      <div className="grid w-full grid-cols-[auto_1fr] gap-2 pt-5" style={{ minWidth: `${items.length * 64 + 40}px` }}>
        <div aria-hidden="true" className="relative h-32 min-w-8 text-right text-[11px] tabular-nums text-muted">
          {[max, step, 0].map((tick, index) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${index * 50}%` }}>{format(tick)}</span>
          ))}
        </div>
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 flex h-32 flex-col justify-between">
            <span className="border-t border-line" />
            <span className="border-t border-line" />
            <span className="border-t border-slate-300" />
          </div>
          <ul className="relative grid gap-1" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
            {items.map(({ label, value }) => (
              <li key={label} className="min-w-0 text-center">
                <div className="relative mx-auto h-32 w-1/2 max-w-12">
                  <span className="absolute left-1/2 mb-1 -translate-x-1/2 text-xs font-bold tabular-nums" style={{ bottom: `${value / max * 100}%` }}>
                    {format(value)}
                  </span>
                  <div aria-hidden="true" className="absolute inset-x-0 bottom-0 rounded-t-md bg-primary" style={{ height: `${value / max * 100}%` }} />
                </div>
                <span className="mt-2 block text-xs leading-tight text-muted">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function ProgressRate({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between gap-2 text-sm"><span>{label}</span><span className="font-semibold tabular-nums">{value === null ? "No data" : `${value}%`}</span></div>
      {value !== null ? <meter aria-label={label} value={value} max={100} className="block h-3 w-full accent-primary [&::-webkit-meter-bar]:rounded-full [&::-webkit-meter-bar]:border-0 [&::-webkit-meter-bar]:bg-slate-100 [&::-webkit-meter-optimum-value]:bg-primary" /> : null}
    </div>
  );
}

type SalesDay = { date: string; netFees: number; platformRevenue: number; bookings: number };

/** Daily net booking fees and Kadao revenue (centavos), with the same layout as the booking trend. */
export function SalesTrend({ days, format }: { days: SalesDay[]; format: Format }) {
  // At least ₱1 so an empty range shows a sensible axis.
  const top = Math.max(100, ...days.flatMap((day) => [day.netFees, day.platformRevenue]));
  const x = (index: number) => (days.length > 1 ? 12 + index / (days.length - 1) * 576 : 300);
  const line = (key: "netFees" | "platformRevenue") => days.map((day, index) => `${x(index)},${168 - day[key] / top * 152}`).join(" ");

  return (
    <>
      <div className="flex flex-wrap gap-4 text-sm text-muted" aria-hidden="true">
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-primary" />Net booking fees</span>
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-success" />Kadao revenue</span>
      </div>
      <div aria-hidden="true" className="grid grid-cols-[auto_1fr] items-stretch gap-2">
        <div className="flex flex-col justify-between py-3 text-right text-xs tabular-nums text-muted sm:py-4">
          <span>{format(top)}</span><span>{format(0)}</span>
        </div>
        <svg viewBox="0 0 600 184" className="h-44 w-full sm:h-56" preserveAspectRatio="none">
          {[16, 54, 92, 130, 168].map((y) => <line key={y} x1="12" x2="588" y1={y} y2={y} stroke="var(--color-line)" />)}
          {days.length > 1 ? (
            <>
              <polyline points={line("netFees")} fill="none" stroke={color(0)} strokeWidth="3" vectorEffect="non-scaling-stroke" />
              <polyline points={line("platformRevenue")} fill="none" stroke="var(--color-success)" strokeWidth="3" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
            </>
          ) : (
            days.map((day) => (
              <g key={day.date}>
                <rect x="220" width="70" y={168 - day.netFees / top * 152} height={day.netFees / top * 152} fill={color(0)} rx="6" />
                <rect x="310" width="70" y={168 - day.platformRevenue / top * 152} height={day.platformRevenue / top * 152} fill="var(--color-success)" rx="6" />
              </g>
            ))
          )}
        </svg>
      </div>
      <div className="flex justify-between text-xs text-muted" aria-hidden="true">
        <span>{days[0]?.date}</span><span>{days.length > 1 ? days.at(-1)?.date : null}</span>
      </div>
      <Collapsible className="rounded-input border border-line">
        <CollapsibleTrigger className="block w-full text-left cursor-pointer rounded-input px-4 py-3 text-sm font-semibold hover:bg-slate-50">Daily sales</CollapsibleTrigger>
        <CollapsibleContent><div className="overflow-hidden rounded-b-input border-t border-line">
          <AdminTable label="Daily sales" className="tabular-nums">
            <TableHeader className={adminTableHeader}>
              <TableRow>
                <TableHead scope="col" className="px-4 py-3">Date</TableHead>
                <TableHead scope="col" className="px-4 py-3 text-right">Paid bookings</TableHead>
                <TableHead scope="col" className="px-4 py-3 text-right">Net fees</TableHead>
                <TableHead scope="col" className="px-4 py-3 text-right">Kadao revenue</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={adminTableRows}>
              {days.map((day) => (
                <TableRow key={day.date} className="hover:bg-slate-50">
                  <TableHead scope="row" className="whitespace-nowrap px-4 py-3 text-left font-semibold"><time dateTime={day.date}>{day.date}</time></TableHead>
                  <TableCell className="px-4 py-3 text-right">{count.format(day.bookings)}</TableCell>
                  <TableCell className="px-4 py-3 text-right">{format(day.netFees)}</TableCell>
                  <TableCell className="px-4 py-3 text-right">{format(day.platformRevenue)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </AdminTable>
        </div></CollapsibleContent>
      </Collapsible>
    </>
  );
}
