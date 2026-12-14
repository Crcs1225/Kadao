"use client";

import { api } from "@kadao/backend/api";
import { useConvex, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Eye, Lock, Plus, Search, Table2 } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { downloadText, toCsv } from "@/lib/csv";
import { errorText } from "@/lib/errors";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminControl, adminSearchInput, adminTableHeader, adminTableRows } from "./admin-table";
import { formatValue, Modal, RecordForm, RecordView, type TableInfo } from "./data-record-dialog";
import { PageLoading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Choice, Choices } from "@/components/ui/choices";

/** Rows shown first; "Load more" adds more (the server reads at most 2,000 per table). */
const FIRST_ROWS = 25;
const EXPORT_ROWS = 2000;

type Sort = { field: string; dir: "asc" | "desc" } | undefined;
type Browse = FunctionReturnType<typeof api.data.browse>;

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
  const columns = data?.columns ?? [];
  const status = data === undefined ? "LoadingFirstPage" : fresh === undefined ? "LoadingMore" : data.rows.length < data.total ? "CanLoadMore" : "Exhausted";
  const editable = table.fields !== null;

  const restart = () => setLimit(FIRST_ROWS);
  const toggleSort = (col: string) => {
    restart();
    setSort((cur) => (cur?.field !== col ? { field: col, dir: "asc" } : cur.dir === "asc" ? { field: col, dir: "desc" } : undefined));
  };

  async function exportCsv() {
    setError(null);
    setExporting(true);
    try {
      const all = await convex.query(api.data.browse, { ...args, page: 0, pageSize: EXPORT_ROWS });
      const cols = all.columns;
      const csv = toCsv(cols, all.rows.map((r) => cols.map((c) => (r._hidden.includes(c) ? "[hidden]" : c === "_creationTime" ? formatValue(c, r[c]) : r[c]))));
      downloadText(`kadao-${table.name}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label={`${table.label} data`}>
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title={table.label} icon={<Table2 className="text-primary" aria-hidden="true" />}
          action={
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="inline-flex items-center gap-2" disabled={exporting || !data} onClick={() => void exportCsv()}>
                <Download size={16} aria-hidden /> {exporting ? "Preparing…" : "Export CSV"}
              </Button>
              {editable ? (
                <Button type="button" className="inline-flex items-center gap-2" onClick={() => setCreating(true)}>
                  <Plus size={16} aria-hidden /> New
                </Button>
              ) : null}
            </div>
          } />

        <div className="flex flex-wrap items-center gap-2 text-sm">
          {editable ? <Pill tone="success">Editable reference data</Pill> : <Pill><Lock size={12} className="mr-1 inline" aria-hidden />Read-only</Pill>}
          <span className="text-muted">{table.description}</span>
          {table.manageAt ? <Link href={table.manageAt} className="font-semibold text-primary underline">Manage on its page</Link> : null}
        </div>

        {/* Table groups as filter chips, the table itself in a rounded select (same look as the other admin filters). */}
        <Choices value={String(table.group)} className="flex flex-wrap items-center gap-2" aria-label="Table group">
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
              <SelectTrigger aria-label="Table" className="h-10 min-h-10 w-full rounded-full px-4 font-semibold sm:w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                {tables.filter((t) => t.group === table.group).map((t) => <SelectItem key={t.name} value={t.name}>{t.label}{t.fields ? " (editable)" : ""}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterField || "none"} onValueChange={(v) => { setFilterField(v === "none" ? "" : v); restart(); }}>
              <SelectTrigger aria-label="Filter field" className="h-10 min-h-10 min-w-0 flex-1 rounded-full px-4 sm:w-40 sm:flex-none"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Filter by field…</SelectItem>
                {columns.filter((c) => !masked.has(c)).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input aria-label="Filter value" className={`${adminControl} min-w-0 flex-1 sm:w-40 sm:flex-none`} placeholder={filterField ? "contains…" : "Choose a field"} disabled={!filterField}
              value={filterValue} onChange={(e) => { setFilterValue(e.target.value); restart(); }} />
          </div>
          <label className="relative w-full sm:w-64">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" aria-label={`Search ${table.label}`} placeholder={`Search ${table.label.toLowerCase()}…`} value={search}
              onChange={(e) => { setSearch(e.target.value); restart(); }} className={adminSearchInput} />
          </label>
        </div>

        <p className="text-xs text-muted">
          Hidden fields stay hidden until you reveal one in a record (each reveal is logged). Money, trips and records are read-only here.
          {data?.truncated ? ` This table has more than ${data.scanned.toLocaleString()} rows: search, sort and export cover the newest ${data.scanned.toLocaleString()}.` : ""}
        </p>
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <AdminTable label={`${table.label} rows`} className="min-w-max">
        <TableHeader className={adminTableHeader}>
          <TableRow>
            {columns.map((c, i) => (
              <TableHead key={c} scope="col" className={`whitespace-nowrap py-4 ${i === 0 ? "px-5 sm:px-8" : "px-4"}`}
                aria-sort={sort?.field === c ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
                {masked.has(c) ? (
                  <span className="inline-flex items-center gap-1" title="Hidden field: not sortable">{c} <Lock size={11} aria-hidden /></span>
                ) : (
                  <button type="button" className="inline-flex items-center gap-1 uppercase tracking-widest hover:text-primary" onClick={() => toggleSort(c)}>
                    {c}
                    {sort?.field === c ? (sort.dir === "asc" ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />) : <ArrowUpDown size={12} className="opacity-40" aria-hidden />}
                  </button>
                )}
              </TableHead>
            ))}
            {columns.length ? <TableHead scope="col" className="sticky right-0 bg-slate-50 px-5 py-4 text-right shadow-[-8px_0_12px_-10px_rgba(15,23,42,0.25)] sm:px-8">Action</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody className={adminTableRows}>
          {data?.rows.map((r) => (
            <TableRow key={r._id} className="group hover:bg-slate-50">
              {columns.map((c, i) => (
                <TableCell key={c} className={`max-w-[16rem] truncate py-4 ${i === 0 ? "px-5 sm:px-8" : "px-4"} ${c === "_id" ? "font-mono text-xs text-muted" : ""}`}>
                  {r._hidden.includes(c) ? <Pill>Hidden</Pill> : c === "_id" ? `${r._id.slice(0, 10)}…` : <span title={formatValue(c, r[c])}>{formatValue(c, r[c])}</span>}
                </TableCell>
              ))}
              <TableCell className="sticky right-0 bg-white px-5 py-4 text-right shadow-[-8px_0_12px_-10px_rgba(15,23,42,0.25)] group-hover:bg-slate-50 sm:px-8">
                <Button type="button" variant="soft" className="inline-flex items-center gap-2 whitespace-nowrap" onClick={() => setOpenId(r._id)} aria-label={`View ${table.label} record ${r._id}`}>
                  <Eye size={16} aria-hidden="true" /> View details
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {!data?.rows.length ? (
            <TableRow><TableCell colSpan={Math.max(columns.length + 1, 1)} className="px-5 py-8 text-sm text-muted sm:px-8">
              {data === undefined ? "Loading rows…" : search || filterValue ? "No rows match these filters." : "This table is empty."}
            </TableCell></TableRow>
          ) : null}
        </TableBody>
      </AdminTable>
      {data && data.total > 0 ? (
        <p className="px-5 py-3 text-xs text-muted sm:px-8">Showing {data.rows.length.toLocaleString()} of {data.total.toLocaleString()}</p>
      ) : null}
      <AdminLoadMore status={status} loadMore={(n) => setLimit((cur) => Math.min(cur + Math.max(n, FIRST_ROWS), EXPORT_ROWS))} label="rows" />

      {openId ? (
        <Modal title={`${table.label} · ${openId.slice(0, 10)}…`} onClose={() => setOpenId(null)}>
          <RecordView table={table} id={openId} onClose={() => setOpenId(null)} />
        </Modal>
      ) : null}
      {creating ? (
        <Modal title={`New ${table.label.toLowerCase().replace(/s$/, "")}`} onClose={() => setCreating(false)}>
          <RecordForm table={table} onDone={(id) => { setCreating(false); if (id) setOpenId(id); }} />
        </Modal>
      ) : null}
    </Card>
  );
}
