"use client";

import { api } from "@kadao/backend/api";
import { useConvex, usePaginatedQuery } from "convex/react";
import { Download, ReceiptText, Search } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Alert, Pill, type Tone } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { downloadText, toCsv } from "@/lib/csv";
import { errorText } from "@/lib/errors";
import { manilaDateTime, peso } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { ADMIN_PADDING, adminControl, adminSearchInput } from "./admin-table";
import { SALES_RANGES, SalesOverview, type SalesRange } from "./sales-overview";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";
import type { FunctionReturnType } from "convex/server";

const METHODS = [
  { value: "", label: "All" },
  { value: "gcash", label: "GCash" },
  { value: "maya", label: "Maya" },
  { value: "credit", label: "Credit" },
  { value: "resort", label: "Resort" },
] as const;
type Method = Exclude<(typeof METHODS)[number]["value"], "">;

const METHOD_LABEL: Record<Method, string> = { gcash: "GCash", maya: "Maya", credit: "Credit", resort: "Resort" };
const STATE: Record<string, { label: string; tone: Tone }> = {
  earned: { label: "Earned", tone: "success" },
  pending: { label: "Open trip", tone: "primary" },
  refunded: { label: "Refunded", tone: "warning" },
  failed: { label: "Failed", tone: "danger" },
};

/** Manila calendar day (YYYY-MM-DD) to the first or last millisecond of that day. */
function manilaDayBound(day: string, end: boolean): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const start = Date.UTC(y, m - 1, d) - 8 * 3600 * 1000;
  return end ? start + 24 * 3600 * 1000 - 1 : start;
}

export function SalesPanel() {
  const [days, setDays] = useState<SalesRange>(7);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Booking fees collected online and what Kadao keeps. Fares go to the drivers and are not Kadao sales.</p>
        <Choices value={String(days)} aria-label="Sales period" className="flex flex-wrap gap-2">
          {SALES_RANGES.map((r) => (
            <Choice key={r.days} value={String(r.days)} onClick={() => setDays(r.days)}>{r.label}</Choice>
          ))}
        </Choices>
      </div>
      <SalesOverview days={days} />
      <Transactions />
    </div>
  );
}

type Sale = FunctionReturnType<typeof api.sales.transactions>["page"][number];
const saleCol = dataColumns<Sale>();
const SALE_COLUMNS = saleCol.columns([
  saleCol.accessor("at", { header: "When (Manila)", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ getValue }) => manilaDateTime(getValue()) }),
  saleCol.accessor("customer", { header: "Customer", meta: { className: "font-semibold text-ink" } }),
  saleCol.accessor("item", {
    header: "Booking",
    cell: ({ row: { original: r } }) => <><p className="text-ink">{r.item}</p><p className="text-xs capitalize text-muted">{r.kind ?? "—"}{r.bookingStatus ? ` · ${r.bookingStatus.replace("_", " ")}` : ""}</p></>,
  }),
  saleCol.accessor("method", {
    header: "Method",
    cell: ({ row: { original: r } }) => <><p className="text-ink">{METHOD_LABEL[r.method]}</p><p className="font-mono text-[11px] text-muted" title="Payment reference (shortened)">{r.reference}</p></>,
  }),
  saleCol.accessor("fee", {
    header: "Fee", meta: { align: "right", className: "tabular-nums" },
    cell: ({ row: { original: r } }) => <><p className="font-bold text-ink">{peso(r.fee)}</p>{r.creditApplied > 0 ? <p className="text-xs text-muted">{peso(r.creditApplied)} credit</p> : null}</>,
  }),
  saleCol.accessor("state", { header: "Outcome", cell: ({ getValue }) => <Pill tone={STATE[getValue()]?.tone ?? "neutral"}>{STATE[getValue()]?.label ?? getValue()}</Pill> }),
  saleCol.accessor("revenue", { header: "Kadao revenue", meta: { align: "right", className: "font-semibold tabular-nums" }, cell: ({ getValue }) => getValue() ? peso(getValue()) : "—" }),
]);

function Transactions() {
  const convex = useConvex();
  const [method, setMethod] = useState<"" | Method>("");
  const [status, setStatus] = useState<"" | "paid" | "failed">("");
  const [search, setSearch] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filters = {
    method: method || undefined,
    status: status || undefined,
    search: search.trim() || undefined,
    from: fromDay ? manilaDayBound(fromDay, false) : undefined,
    to: toDay ? manilaDayBound(toDay, true) : undefined,
  };
  const rangeInvalid = filters.from !== undefined && filters.to !== undefined && filters.from > filters.to;
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.sales.transactions, rangeInvalid ? "skip" : filters, { initialNumItems: 25 });
  const narrowed = Boolean(status || fromDay || toDay);

  async function exportCsv() {
    setError(null);
    setExporting(true);
    try {
      const { rows: all, truncated } = await convex.query(api.sales.exportTransactions, filters);
      const csv = toCsv(
        ["When (Manila)", "Customer", "Type", "Destination / tour", "Method", "Payment", "Outcome", "Charged (PHP)", "Credit used (PHP)", "Fee total (PHP)", "Kadao revenue (PHP)", "Reference", "Booking id"],
        all.map((r) => [
          manilaDateTime(r.at), r.customer, r.kind ?? "", r.item, METHOD_LABEL[r.method], r.status, STATE[r.state]?.label ?? r.state,
          (r.charged / 100).toFixed(2), (r.creditApplied / 100).toFixed(2), (r.fee / 100).toFixed(2), (r.revenue / 100).toFixed(2), r.reference, r.bookingId,
        ]),
      );
      downloadText(`kadao-sales-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      if (truncated) setError("The export holds the newest 5,000 payments. Narrow the dates for older ones.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Transactions">
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title="Transactions" icon={<ReceiptText className="text-primary" aria-hidden="true" />}
          action={
            <Button type="button" variant="outline" className="inline-flex items-center gap-2" disabled={exporting || rangeInvalid} onClick={() => void exportCsv()}>
              <Download size={16} aria-hidden /> {exporting ? "Preparing…" : "Export CSV"}
            </Button>
          } />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Choices value={String(method)} aria-label="Payment method" className="flex flex-wrap gap-2">
            {METHODS.map((m) => (
              <Choice key={m.value} value={String(m.value)} onClick={() => setMethod(m.value)}>{m.label}</Choice>
            ))}
          </Choices>
          <label className="relative w-full sm:w-72">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" aria-label="Search transactions" placeholder="Search customer, place, reference…" value={search} onChange={(e) => setSearch(e.target.value)} className={adminSearchInput} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={status || "both"} onValueChange={(v) => setStatus((v === "both" ? "" : v) as typeof status)}>
            <SelectTrigger aria-label="Payment status" className="h-10 min-h-10 w-full rounded-full px-4 sm:w-auto"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="both">Paid and failed</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
          <label className="flex flex-1 items-center gap-2 text-sm text-muted sm:flex-none">
            From <DatePicker aria-label="From date" className={`${adminControl} min-w-0 flex-1`} value={fromDay} onChange={(day) => setFromDay(day)} />
          </label>
          <label className="flex flex-1 items-center gap-2 text-sm text-muted sm:flex-none">
            To <DatePicker aria-label="To date" className={`${adminControl} min-w-0 flex-1`} value={toDay} onChange={(day) => setToDay(day)} />
          </label>
          {narrowed ? (
            <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline min-h-10 px-2 text-sm text-primary" onClick={() => { setStatus(""); setFromDay(""); setToDay(""); }}>Clear</Button>
          ) : null}
        </div>
        <p className="text-xs text-muted">Payments are read-only. Refunds happen through cancellation (to the original method or credit) and the accountant flow, so the ledger always matches.</p>
        {rangeInvalid ? <Alert>The start date must be before the end date.</Alert> : null}
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <DataTable label="Transactions" data={pageStatus === "LoadingFirstPage" ? undefined : rows} columns={SALE_COLUMNS} getRowId={(r) => r._id}
        complete={pageStatus === "Exhausted"} className={cn("min-w-[56rem]", ADMIN_PADDING)} loadingText="Loading transactions…"
        empty={pageStatus === "Exhausted" ? (search || method || narrowed ? "No payments match these filters." : "No payments yet.") : "No matches in the payments checked so far."} />
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="transactions" searching={Boolean(search.trim())} />
    </Card>
  );
}
