"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Pill, Section } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { downloadText, toCsv } from "@/lib/csv";
import { manilaToday, pesoExact } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import type { FunctionReturnType } from "convex/server";

const RESULT = { met: { tone: "success", label: "Met" }, missed: { tone: "danger", label: "Missed" }, no_data: { tone: "neutral", label: "No data" } } as const;
const DAY = 86_400_000;

/** Monday of the Manila week containing `date` (YYYY-MM-DD), minus `weeksBack` weeks. */
function mondayOf(date: string, weeksBack = 0) {
  const at = Date.parse(`${date}T00:00:00Z`);
  const weekday = (new Date(at).getUTCDay() + 6) % 7;
  return new Date(at - (weekday + weeksBack * 7) * DAY).toISOString().slice(0, 10);
}
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** P1-18 / R-14: one pay week against the Gate 1 pilot targets, to review and share each Monday. */
type Gate = NonNullable<FunctionReturnType<typeof api.weeklyReport.weekly>>["gate1"][number];
const gateCol = dataColumns<Gate>();
const GATE_COLUMNS = gateCol.columns([
  gateCol.accessor("label", { header: "Measure", cell: ({ row: { original: g } }) => <><span className="font-semibold">{g.label}</span><span className="block text-xs text-muted">{g.detail}</span></> }),
  gateCol.accessor("value", { header: "This week", sortUndefined: "last", meta: { className: "font-bold tabular-nums" }, cell: ({ row: { original: g } }) => g.value === null ? "—" : `${g.value}${g.unit === "%" ? "%" : g.unit ? ` ${g.unit}` : ""}` }),
  gateCol.accessor("target", { header: "Target", enableSorting: false }),
  gateCol.accessor("result", { header: "Result", cell: ({ getValue }) => <Pill tone={RESULT[getValue()].tone}>{RESULT[getValue()].label}</Pill> }),
]);

export function WeeklyReport() {
  const weeks = Array.from({ length: 12 }, (_, i) => mondayOf(manilaToday(), i + 1));
  const [weekStart, setWeekStart] = useState(weeks[0]!);
  const r = useQuery(api.weeklyReport.weekly, { weekStart });

  function exportCsv() {
    if (!r) return;
    const rows: unknown[][] = [
      ["Week", `${r.weekStart} to ${r.weekEnd}`, "", ""],
      ...r.gate1.map((g) => [g.label, g.value === null ? "" : `${g.value}${g.unit ? ` ${g.unit}` : ""}`, g.target, RESULT[g.result].label]),
      ["Rides booked", r.rides.booked, "", ""], ["Tours booked", r.rides.tours, "", ""],
      ["Completed", r.rides.completed, "", ""], ["Cancelled", r.rides.cancelled, "", ""], ["No-show", r.rides.noShow, "", ""],
      ["Driver earnings", (r.drivers.earned / 100).toFixed(2), "", ""], ["Active drivers", r.drivers.active, "", ""],
      ["Earnings per active driver", (r.drivers.perDriver / 100).toFixed(2), "", ""], ["Paid to drivers this week", (r.drivers.paidThisWeek / 100).toFixed(2), "", ""],
      ["Kadao revenue", (r.kadaoRevenue / 100).toFixed(2), "", ""], ["SOS", r.sos, "", ""],
      ...r.complaints.map((c) => [`Report: ${c.label}`, c.count, "", c.serious ? "Serious" : ""]),
    ];
    downloadText(`kadao-weekly-report-${r.weekStart}.csv`, toCsv(["Measure", "Value", "Target", "Result"], rows));
  }

  return (
    <div className="space-y-6">
      <Section variant="admin" title="Weekly pilot report">
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <label className="text-sm font-semibold">Week (Monday to Sunday)
            <Select value={weekStart} onValueChange={(v) => setWeekStart(v)}><SelectTrigger className="mt-1 h-10"><SelectValue /></SelectTrigger><SelectContent>
              {weeks.map((w) => <SelectItem key={w} value={w}>{fmt(w)}</SelectItem>)}
            </SelectContent></Select>
          </label>
          <span className="flex gap-2">
            <Button type="button" variant="outline" disabled={!r} onClick={exportCsv}>Download CSV</Button>
            <Button type="button" variant="outline" onClick={() => window.print()}>Print</Button>
          </span>
        </div>
        {r === undefined ? <PageLoading /> : (
          <>
            <p className="mt-4 text-sm text-muted">{fmt(r.weekStart)} to {fmt(r.weekEnd)}. Trips count in the week they ended. Targets are the Gate 1 targets in the roadmap.</p>
            {r.truncated ? <p className="mt-2 text-sm text-warning">Very busy week: some counts may be incomplete.</p> : null}
            <DataTable label="Gate 1 measures" data={r.gate1} columns={GATE_COLUMNS} getRowId={(g) => g.id} empty="No measures."
              className="mt-4 w-full min-w-[36rem] [&_td]:py-2 [&_th]:py-2" headClassName="text-xs uppercase text-muted" bodyClassName="divide-y divide-line" rowClassName={() => "align-top"} />
          </>
        )}
      </Section>

      {r ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Section variant="admin" title="Trips">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">Rides booked</dt><dd className="text-lg font-bold">{r.rides.booked}</dd></div>
              <div><dt className="text-muted">Tours booked</dt><dd className="text-lg font-bold">{r.rides.tours}</dd></div>
              <div><dt className="text-muted">Completed</dt><dd className="text-lg font-bold">{r.rides.completed}</dd></div>
              <div><dt className="text-muted">Cancelled</dt><dd className="text-lg font-bold">{r.rides.cancelled}</dd></div>
              <div><dt className="text-muted">No-show</dt><dd className="text-lg font-bold">{r.rides.noShow}</dd></div>
              <div><dt className="text-muted">Kadao revenue</dt><dd className="text-lg font-bold tabular-nums">{pesoExact(r.kadaoRevenue)}</dd></div>
            </dl>
          </Section>
          <Section variant="admin" title="Drivers">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">Earned</dt><dd className="text-lg font-bold tabular-nums">{pesoExact(r.drivers.earned)}</dd></div>
              <div><dt className="text-muted">Active drivers</dt><dd className="text-lg font-bold">{r.drivers.active}</dd></div>
              <div><dt className="text-muted">Per active driver</dt><dd className="text-lg font-bold tabular-nums">{pesoExact(r.drivers.perDriver)}</dd></div>
              <div><dt className="text-muted">Paid this week</dt><dd className="text-lg font-bold tabular-nums">{pesoExact(r.drivers.paidThisWeek)}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-muted">{r.drivers.note}</p>
          </Section>
          <Section variant="admin" title="Reports and SOS">
            {r.complaints.length === 0 ? <p className="text-sm text-muted">No reports this week.</p> : (
              <ul className="space-y-1 text-sm">
                {r.complaints.map((c) => <li key={c.category} className="flex justify-between gap-2"><span>{c.label}{c.serious ? " (serious)" : ""}</span><b>{c.count}</b></li>)}
              </ul>
            )}
            <p className="mt-3 text-sm">SOS presses: <b>{r.sos}</b></p>
          </Section>
        </div>
      ) : null}
    </div>
  );
}
