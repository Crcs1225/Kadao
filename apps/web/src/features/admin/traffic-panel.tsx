"use client";

import { api } from "@kadao/backend/api";
import { addDays } from "@kadao/core";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Download, Printer } from "lucide-react";
import { useState } from "react";

import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { Alert, Pill, TableScroll } from "@/components/ui/console-ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { manilaToday, peso } from "@/lib/format";

export type TrafficReport = NonNullable<FunctionReturnType<typeof api.traffic.table>>;
export type TrafficRow = TrafficReport["rows"][number];

const PERIODS = [7, 30, 90] as const;
export const KIND_LABEL = { resort: "Stay", restaurant: "Restaurant", guide: "Guide", driver: "Driver" } as const;

/** "Was 10, now 15" as +50 %; new traffic from nothing as "new". */
export function change(now: number, before: number) {
  if (before === 0) return now > 0 ? "new" : "—";
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

export function periodFor(days: number) {
  const to = manilaToday();
  return { from: addDays(to, -(days - 1)), to };
}

/**
 * "Traffic we send" (G-07, decided 2026-12-14): per business, guide and driver, what Kadao brought them, with the change
 * from the period before. Proof for partners that Kadao sends them guests; export as CSV or print a one-page report.
 */
export function TrafficPanel() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const period = periodFor(days);
  const report = useQuery(api.traffic.table, period);
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted">Page views, visitors, contact taps, inquiries, customer shares and bookings Kadao brought each business, guide and driver. Bookings on Kadao are counted each night for the day before. Open a row for its one-page report.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Choices value={String(days)} aria-label="Period" className="flex flex-wrap gap-2">
          {PERIODS.map((p) => <Choice key={p} value={String(p)} onClick={() => setDays(p)}>Last {p} days</Choice>)}
        </Choices>
        <Button type="button" variant="outline" size="sm" disabled={!report?.rows.length} onClick={() => report && downloadCsv(report)}><Download size={14} aria-hidden />CSV</Button>
      </div>
      {report === undefined ? <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">Loading traffic…</p>
        : report === null ? <Alert>Choose a period of up to a year.</Alert>
          : <>
            {report.truncated ? <Alert>Very busy period: only part of it is counted. Choose a shorter period for exact numbers.</Alert> : null}
            {report.rows.length === 0 ? <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">No traffic in this period yet.</p> : (
              <TableScroll label="Traffic per business">
                <Table className="min-w-[56rem]">
                  <TableHeader><TableRow>
                    <TableHead>Business</TableHead><TableHead className="text-right">Views</TableHead><TableHead className="text-right">Visitors</TableHead>
                    <TableHead className="text-right">Contact taps</TableHead><TableHead className="text-right">Inquiries</TableHead><TableHead className="text-right">Shares</TableHead>
                    <TableHead className="text-right">Bookings</TableHead><TableHead className="text-right">Value</TableHead><TableHead className="text-right">Views vs before</TableHead><TableHead>Top source</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {report.rows.map((r) => (
                      <TableRow key={r.listingId}>
                        <TableCell><Link href={`/admin/traffic/report?listing=${encodeURIComponent(r.listingId)}&from=${report.from}&to=${report.to}`} className="font-semibold text-primary underline">{r.name}</Link> <Pill>{KIND_LABEL[r.kind]}</Pill></TableCell>
                        <TableCell className="text-right tabular-nums">{r.views}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.visitors}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.contacts}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.inquiries}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.shares}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.bookings + r.booked}</TableCell>
                        <TableCell className="text-right tabular-nums">{peso(r.bookingValue + r.bookedValue)}</TableCell>
                        <TableCell className="text-right tabular-nums">{change(r.views, r.previous.views)}</TableCell>
                        <TableCell className="text-sm text-muted">{r.sources[0]?.name ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableScroll>
            )}
            <p className="text-xs text-muted">Bookings: on Kadao (stays confirmed, tours done, orders served; drivers: rides finished) plus inquiries the admins marked Booked. Value is in pesos as recorded.</p>
          </>}
    </div>
  );
}

const csvCell = (value: string | number) => {
  const text = String(value);
  // A leading = + - @ (or a tab or carriage return before one) would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

function downloadCsv(report: TrafficReport) {
  const header = ["Business", "Type", "Views", "Visitors", "Contact taps", "Inquiries", "Shares", "Bookings on Kadao", "Booking value (PHP)", "Inquiries booked", "Inquiry booking value (PHP)", "Views before", "Top sources"];
  const lines = report.rows.map((r) => [
    r.name, KIND_LABEL[r.kind], r.views, r.visitors, r.contacts, r.inquiries, r.shares, r.bookings, (r.bookingValue / 100).toFixed(2), r.booked, (r.bookedValue / 100).toFixed(2), r.previous.views,
    r.sources.map((s) => `${s.name} ${s.views}`).join("; "),
  ]);
  const csv = [header, ...lines].map((row) => row.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `kadao-traffic-${report.from}-to-${report.to}.csv`;
  a.click();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One business's page for a period, made to print on one sheet (G-07). */
export function TrafficReportPage({ listingId, from, to }: { listingId: string; from: string; to: string }) {
  const report = useQuery(api.traffic.table, { from, to, listingId });
  const row = report?.rows[0];
  if (report === undefined) return <p className="p-8 text-sm text-muted">Loading report…</p>;
  if (!report || !row) return <p className="p-8 text-sm text-muted">No traffic for this business in {from} to {to}.</p>;
  const stats: [string, number, number][] = [
    ["Page views", row.views, row.previous.views], ["Visitors", row.visitors, row.previous.visitors], ["Contact taps", row.contacts, row.previous.contacts],
    ["Inquiries", row.inquiries, row.previous.inquiries], ["Customer shares", row.shares, row.previous.shares], ["Bookings", row.bookings + row.booked, row.previous.bookings + row.previous.booked],
  ];
  return (
    <article className="mx-auto max-w-3xl space-y-6 bg-white p-8 print:p-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-primary">Kadao · Traffic we sent you</p>
          <h1 className="text-3xl font-extrabold text-ink">{row.name}</h1>
          <p className="text-sm text-muted">{KIND_LABEL[row.kind]} · {from} to {to} (compared with {report.prevFrom} to {report.prevTo})</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="print:hidden" onClick={() => window.print()}><Printer size={14} aria-hidden />Print</Button>
      </div>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map(([label, now, before]) => (
          <div key={label} className="rounded-2xl border border-line p-4">
            <p className="text-sm text-muted">{label}</p>
            <p className="text-3xl font-extrabold tabular-nums text-ink">{now}</p>
            <p className="text-xs text-muted">{change(now, before)} vs before ({before})</p>
          </div>
        ))}
      </section>
      <section className="rounded-2xl border border-line p-4">
        <h2 className="font-bold text-ink">Booking value</h2>
        <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{peso(row.bookingValue + row.bookedValue)}</p>
        <p className="text-xs text-muted">Bookings on Kadao {peso(row.bookingValue)} · bookings from Kadao inquiries {peso(row.bookedValue)} (as you told us)</p>
      </section>
      <section className="rounded-2xl border border-line p-4">
        <h2 className="font-bold text-ink">Where your visitors came from</h2>
        {row.sources.length === 0 ? <p className="mt-1 text-sm text-muted">No page views in this period.</p> : (
          <ul className="mt-2 divide-y divide-line text-sm">{row.sources.map((s) => <li key={s.name} className="flex justify-between py-1.5"><span>{s.name}</span><span className="tabular-nums">{s.views} views</span></li>)}</ul>
        )}
      </section>
      <p className="text-xs text-muted">Counted by Kadao: each visitor once a day per page. Bookings on Kadao are counted the night after. Questions: support@kadao.app</p>
    </article>
  );
}
