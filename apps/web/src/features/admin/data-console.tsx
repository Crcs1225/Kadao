"use client";

import { api } from "@kadao/backend/api";
import { useConvex, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Download, Eye, Lock, Plus, Search, Table2 } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { downloadText, toCsv } from "@/lib/csv";
import { errorText } from "@/lib/errors";
import { manilaToday } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { adminControl, adminSearchInput } from "./admin-table";
import { Modal, RecordForm, RecordView, type TableInfo } from "./data-record-dialog";
import { fieldLabel, shortValue, valueText } from "./record-words";
import { PageLoading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { DataTable, dataColumns } from "@/components/ui/data-table";

/** Rows shown first; "Load more" adds more (the server reads at most 2,000 per table). */
const FIRST_ROWS = 25;
const EXPORT_ROWS = 2000;

type Sort = { field: string; dir: "asc" | "desc" } | undefined;
type Browse = FunctionReturnType<typeof api.data.browse>;
const NO_COLUMNS: string[] = [];
const gridCol = dataColumns<Browse["rows"][number]>();

export function DataConsole() {
  const tables = useQuery(api.data.tables, {});
  const [tableName, setTableName] = useState("bookings");
  if (tables === undefined) return <PageLoading />;
  const table = tables.find((t) => t.name === tableName) ?? tables[0]!;
  // Remount on table change so search, filter, sort and rows start fresh.
  return <TableBrowser key={table.name} tables={tables} table={table} onTable={setTableName} />;
}

function TableBrowser({ tables, table, onTable }: { tables: TableInfo[]; table: TableInfo; onTable: (name: string) => void }) {
  const convex = useConvex();
  const groups = [...new Set(tables.map((t) => t.group))];
  const [search, setSearch] = useState("");
  const [filterField, setFilterField] = useState("");
  const [filterValue, setFilterValue] = useState("");
  const [sort, setSort] = useState<Sort>(undefined);
  const [limit, setLimit] = useState(FIRST_ROWS);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deferredSearch = useDeferredValue(search.trim());
  const deferredFilter = useDeferredValue(filterValue.trim());
  const masked = new Set(table.masked);
  const args = {
    table: table.name,
    search: deferredSearch || undefined,
    filter: filterField && deferredFilter ? { field: filterField, value: deferredFilter } : undefined,
    sort,
  };
  const fresh = useQuery(api.data.browse, { ...args, page: 0, pageSize: limit });
  // Keep the rows on screen while a bigger page or a new filter loads (no flash of "Loading").
  const [shown, setShown] = useState<Browse | undefined>(fresh);
  if (fresh !== undefined && fresh !== shown) setShown(fresh);
  const data = fresh ?? shown;
  // When it was made comes first; the record's own code and the town (always the same) are left out.
  const columns = useMemo(() => {
    const all = data?.columns ?? NO_COLUMNS;
    return all.length ? ["_creationTime", ...all.filter((c) => !["_creationTime", "_id", "tenantId"].includes(c))] : all;
  }, [data?.columns]);
  const status = data === undefined ? "LoadingFirstPage" : fresh === undefined ? "LoadingMore" : data.rows.length < data.total ? "CanLoadMore" : "Exhausted";
  const names = data?.names;
  const editable = table.fields !== null;

  const restart = () => setLimit(FIRST_ROWS);
  const maskedKey = table.masked.join(",");
  const labels = useMemo(() => new Map(table.fields?.map((f) => [f.name, f.label])), [table.fields]);
  const gridColumns = useMemo(() => {
    const labelOf = (c: string) => labels.get(c) ?? fieldLabel(c);
    const hidden = new Set(maskedKey ? maskedKey.split(",") : []);
    const edge = "sticky right-0 shadow-[-8px_0_12px_-10px_rgba(15,23,42,0.25)]";
    return gridCol.columns([
      ...columns.map((c, i) => gridCol.accessor((r) => r[c], {
        id: c, enableSorting: !hidden.has(c),
        header: () => hidden.has(c) ? <span className="inline-flex items-center gap-1" title="Private: open the record to see it">{labelOf(c)} <Lock size={11} aria-hidden /></span> : labelOf(c),
        meta: {
          headClassName: `whitespace-nowrap py-4 ${i === 0 ? "px-5 sm:px-8" : "px-4"}`,
          className: `max-w-[16rem] truncate py-4 ${i === 0 ? "px-5 sm:px-8" : "px-4"}`,
        },
        cell: ({ row: { original: r } }) => r._hidden.includes(c) ? <Pill>Hidden</Pill> : <span title={valueText(c, r[c])}>{names?.[String(r[c])] ?? shortValue(c, r[c])}</span>,
      })),
      ...(columns.length ? [gridCol.display({
        id: "action", header: "Action",
        meta: { align: "right", headClassName: `${edge} bg-slate-50 px-5 py-4 sm:px-8`, className: `${edge} bg-white px-5 py-4 group-hover:bg-slate-50 sm:px-8` },
        cell: ({ row: { original: r } }) => (
          <Button type="button" variant="soft" className="inline-flex items-center gap-2 whitespace-nowrap" onClick={() => setOpenId(r._id)} aria-label={`View ${table.label} record ${r._id}`}>
            <Eye size={16} aria-hidden="true" /> Open
          </Button>
        ),
      })] : []),
    ]);
  }, [columns, maskedKey, labels, names, table.label]);

  async function exportCsv() {
    setError(null);
    setExporting(true);
    try {
      const all = await convex.query(api.data.browse, { ...args, page: 0, pageSize: EXPORT_ROWS });
      const cols = all.columns;
      const csv = toCsv(cols, all.rows.map((r) => cols.map((c) => (r._hidden.includes(c) ? "[hidden]" : c === "_creationTime" ? valueText(c, r[c]) : r[c]))));
      downloadText(`kadao-${table.name}-${manilaToday()}.csv`, csv);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label={table.label}>
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title={table.label} icon={<Table2 className="text-primary" aria-hidden="true" />}
          action={
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="inline-flex items-center gap-2" disabled={exporting || !data} onClick={() => void exportCsv()}>
                <Download size={16} aria-hidden /> {exporting ? "Preparing…" : "Download"}
              </Button>
              {editable ? (
                <Button type="button" className="inline-flex items-center gap-2" onClick={() => setCreating(true)}>
                  <Plus size={16} aria-hidden /> Add
                </Button>
              ) : null}
            </div>
          } />

        <div className="flex flex-wrap items-center gap-2 text-sm">
          {editable ? <Pill tone="success">You can edit this</Pill> : <Pill><Lock size={12} className="mr-1 inline" aria-hidden />Look only</Pill>}
          <span className="text-muted">{table.description}</span>
          {table.manageAt ? <Link href={table.manageAt} className="font-semibold text-primary underline">Change it on its own page</Link> : null}
        </div>

        {/* Table groups as filter chips, the table itself in a rounded select (same look as the other admin filters). */}
        <Choices value={String(table.group)} className="flex flex-wrap items-center gap-2" aria-label="Kind of record">
          {groups.map((g) => {
            const first = tables.find((t) => t.group === g)!;
            return (
              <Choice key={g} value={String(g)} onClick={() => onTable(first.name)}>
                {g}
              </Choice>
            );
          })}
        </Choices>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Select value={table.name} onValueChange={onTable}>
              <SelectTrigger aria-label="Which records" className="h-10 min-h-10 w-full rounded-full px-4 font-semibold sm:w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                {tables.filter((t) => t.group === table.group).map((t) => <SelectItem key={t.name} value={t.name}>{t.label}{t.fields ? " (can edit)" : ""}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterField || "none"} onValueChange={(v) => { setFilterField(v === "none" ? "" : v); restart(); }}>
              <SelectTrigger aria-label="Only where" className="h-10 min-h-10 min-w-0 flex-1 rounded-full px-4 sm:w-40 sm:flex-none"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Only where…</SelectItem>
                {columns.filter((c) => !masked.has(c)).map((c) => <SelectItem key={c} value={c}>{labels.get(c) ?? fieldLabel(c)}</SelectItem>)}
              </SelectContent>
            </Select>
            {filterField ? <Input aria-label="Contains" className={`${adminControl} min-w-0 flex-1 sm:w-40 sm:flex-none`} placeholder="contains…"
              value={filterValue} onChange={(e) => { setFilterValue(e.target.value); restart(); }} /> : null}
          </div>
          <label className="relative w-full sm:w-64">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" aria-label={`Search ${table.label}`} placeholder={`Search ${table.label.toLowerCase()}…`} value={search}
              onChange={(e) => { setSearch(e.target.value); restart(); }} className={adminSearchInput} />
          </label>
        </div>

        <p className="text-xs text-muted">
          Private details stay hidden until you open a record and press Show. Kadao writes down who looked.
          {data?.truncated ? ` Only the newest ${data.scanned.toLocaleString()} are searched and downloaded.` : ""}
        </p>
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <DataTable label={`${table.label} rows`} data={data?.rows} columns={gridColumns} getRowId={(r) => r._id} className="min-w-max"
        sorting={sort ? [{ id: sort.field, desc: sort.dir === "desc" }] : []}
        onSortingChange={(next) => { restart(); setSort(next[0] ? { field: next[0].id, dir: next[0].desc ? "desc" : "asc" } : undefined); }}
        rowClassName={() => "group"} loadingText="Loading…"
        empty={search || filterValue ? "Nothing matches." : "Nothing here yet."} />
      {data && data.total > 0 ? (
        <p className="px-5 py-3 text-xs text-muted sm:px-8">Showing {data.rows.length.toLocaleString()} of {data.total.toLocaleString()}</p>
      ) : null}
      <AdminLoadMore status={status} loadMore={(n) => setLimit((cur) => Math.min(cur + Math.max(n, FIRST_ROWS), EXPORT_ROWS))} label="records" />

      {openId ? (
        <Modal title={table.label} onClose={() => setOpenId(null)}>
          <RecordView table={table} id={openId} onClose={() => setOpenId(null)} />
        </Modal>
      ) : null}
      {creating ? (
        <Modal title={`Add to ${table.label.toLowerCase()}`} onClose={() => setCreating(false)}>
          <RecordForm table={table} onDone={(id) => { setCreating(false); if (id) setOpenId(id); }} />
        </Modal>
      ) : null}
    </Card>
  );
}
