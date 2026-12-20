"use client";

import { api } from "@kadao/backend/api";
import { useConvex, usePaginatedQuery, useQuery } from "convex/react";
import { Download, History, Search } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { downloadText, toCsv } from "@/lib/csv";
import { errorText } from "@/lib/errors";
import { manilaDateTime, peso } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { ADMIN_PADDING, adminControl, adminSearchInput } from "./admin-table";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";
import type { FunctionReturnType } from "convex/server";

export const AREAS: Record<string, string> = {
  settingsVersions: "Settings", fareTables: "Older fares", rideRates: "Ride rates", drivers: "Drivers", guides: "Guides", resorts: "Resorts", reports: "Reports",
  profiles: "Accounts", destinations: "Destinations", terminals: "Terminals", tours: "Tours", rooms: "Rooms", notifications: "Notifications",
  bookings: "Bookings", payments: "Payments", refundRequests: "Refunds", restaurants: "Restaurants", sosEvents: "SOS events", resortBookings: "Resort bookings",
};

const areaLabel = (entity: string) => AREAS[entity] ?? entity;

/** Manila calendar day (YYYY-MM-DD) to the first or last millisecond of that day. */
function manilaDayBound(day: string, end: boolean): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const start = Date.UTC(y, m - 1, d) - 8 * 3600 * 1000;
  return end ? start + 24 * 3600 * 1000 - 1 : start;
}

function parseChanges(detail: string): Record<string, { before: unknown; after: unknown }> | null {
  try {
    const parsed: unknown = JSON.parse(detail);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, { before: unknown; after: unknown }>) : null;
  } catch {
    // Truncated entries are shown as stored.
    return null;
  }
}

/** Money fields are stored in centavos; show them in pesos. */
const MONEY_FIELD = /(fare|price|rate|fee|amount)/i;
const show = (key: string, v: unknown) =>
  v === null || v === undefined || v === "" ? "empty" : typeof v === "number" && MONEY_FIELD.test(key) ? peso(v) : typeof v === "string" ? v : JSON.stringify(v);

/** Edits are stored as {"field":{"before":…,"after":…}}; show them as readable lines. */
function Detail({ action, detail }: { action: string; detail: string }) {
  const changes = action === "data.update" ? parseChanges(detail) : null;
  if (changes) {
    return (
      <ul className="space-y-0.5">
        {Object.entries(changes).map(([key, c]) => (
          <li key={key} className="break-words">
            <b className="font-semibold">{key}</b>: <span className="text-muted line-through">{show(key, c?.before)}</span> → {show(key, c?.after)}
          </li>
        ))}
      </ul>
    );
  }
  return <span className="break-words">{detail || "—"}</span>;
}

type Entry = FunctionReturnType<typeof api.activity.page>["page"][number];
const activityCol = dataColumns<Entry>();
const ACTIVITY_COLUMNS = activityCol.columns([
  activityCol.accessor("at", { header: "When (Manila)", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ getValue }) => manilaDateTime(getValue()) }),
  activityCol.accessor((r) => r.actor.kind === "system" ? "" : r.actor.name, {
    id: "who", header: "Who",
    cell: ({ row: { original: r } }) => r.actor.kind === "system" ? <Pill>System</Pill> : (
      <>
        <p className="font-semibold text-ink">{r.actor.name}</p>
        {r.actor.username ? <p className="text-xs text-muted">@{r.actor.username}</p> : null}
      </>
    ),
  }),
  activityCol.accessor("label", { header: "Action", meta: { className: "font-bold text-ink" } }),
  activityCol.accessor((r) => areaLabel(r.entity), {
    id: "area", header: "Area",
    cell: ({ row: { original: r } }) => <><p className="text-ink">{areaLabel(r.entity)}</p><p className="font-mono text-[11px] text-muted" title={r.entityId}>{r.entityId.slice(0, 10)}…</p></>,
  }),
  activityCol.display({ id: "details", header: "Details", meta: { className: "max-w-md whitespace-normal text-xs" }, cell: ({ row: { original: r } }) => <Detail action={r.action} detail={r.detail} /> }),
]);

export function ActivityLog() {
  const [search, setSearch] = useState("");
  const [entity, setEntity] = useState("");
  const [actor, setActor] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const convex = useConvex();
  const options = useQuery(api.activity.filterOptions, {});

  const filters = {
    search: search.trim() || undefined,
    entity: entity || undefined,
    actor: actor || undefined,
    from: fromDay ? manilaDayBound(fromDay, false) : undefined,
    to: toDay ? manilaDayBound(toDay, true) : undefined,
  };
  const rangeInvalid = filters.from !== undefined && filters.to !== undefined && filters.from > filters.to;
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.activity.page, rangeInvalid ? "skip" : filters, { initialNumItems: 25 });
  const narrowed = Boolean(actor || fromDay || toDay);

  async function exportCsv() {
    setError(null);
    setExporting(true);
    try {
      const { rows: all, truncated } = await convex.query(api.activity.exportRows, filters);
      const csv = toCsv(
        ["When (Manila)", "Who", "Username", "Action", "Area", "Record id", "Details"],
        all.map((r) => [manilaDateTime(r.at), r.actor.name, r.actor.username ?? "", r.label, areaLabel(r.entity), r.entityId, r.detail]),
      );
      downloadText(`kadao-activity-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      if (truncated) setError("The export holds the newest 5,000 entries. Narrow the dates for older ones.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Activity log">
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title="Activity Log" icon={<History className="text-primary" aria-hidden="true" />}
          action={
            <Button type="button" variant="outline" className="inline-flex items-center gap-2" disabled={exporting || rangeInvalid} onClick={() => void exportCsv()}>
              <Download size={16} aria-hidden /> {exporting ? "Preparing…" : "Export CSV"}
            </Button>
          } />
        <p className="text-sm text-muted">Every change to fares, settings, verification, suspensions, roles and records, with who made it. Entries cannot be edited or deleted.</p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Choices value={String(entity)} aria-label="Area" className="flex flex-wrap gap-2">
            <Choice value={String("")} onClick={() => setEntity("")}>All</Choice>
            {options?.entities.map((e) => (
              <Choice key={e} value={String(e)} onClick={() => setEntity(e)}>{areaLabel(e)}</Choice>
            ))}
          </Choices>
          <label className="relative w-full sm:w-72">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" aria-label="Search activity" placeholder="Search activity…" value={search} onChange={(e) => setSearch(e.target.value)} className={adminSearchInput} />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={actor || "everyone"} onValueChange={(v) => setActor(v === "everyone" ? "" : v)}>
            <SelectTrigger aria-label="Who" className="h-10 min-h-10 w-full rounded-full px-4 sm:w-auto"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="everyone">Everyone</SelectItem>
              <SelectItem value="system">System (automatic)</SelectItem>
              {options?.actors.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className="flex flex-1 items-center gap-2 text-sm text-muted sm:flex-none">
            From <DatePicker aria-label="From date" className={`${adminControl} min-w-0 flex-1`} value={fromDay} onChange={(day) => setFromDay(day)} />
          </label>
          <label className="flex flex-1 items-center gap-2 text-sm text-muted sm:flex-none">
            To <DatePicker aria-label="To date" className={`${adminControl} min-w-0 flex-1`} value={toDay} onChange={(day) => setToDay(day)} />
          </label>
          {narrowed ? (
            <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline min-h-10 px-2 text-sm text-primary" onClick={() => { setActor(""); setFromDay(""); setToDay(""); }}>
              Clear
            </Button>
          ) : null}
        </div>
        {rangeInvalid ? <Alert>The start date must be before the end date.</Alert> : null}
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <DataTable label="Activity log entries" data={pageStatus === "LoadingFirstPage" ? undefined : rows} columns={ACTIVITY_COLUMNS} getRowId={(r) => r._id}
        complete={pageStatus === "Exhausted"} className={cn("min-w-[48rem]", ADMIN_PADDING)} rowClassName={() => "align-top"} loadingText="Loading activity…"
        empty={pageStatus === "Exhausted" ? (search || entity || narrowed ? "No entries match these filters." : "No activity yet.") : "No matches in the entries checked so far."} />
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="entries" searching={Boolean(search.trim())} />
    </Card>
  );
}
