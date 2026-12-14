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
import { AdminTable, adminControl, adminSearchInput, adminTableHeader, adminTableRows } from "./admin-table";
import { SALES_RANGES, SalesOverview, type SalesRange } from "./sales-overview";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Choice, Choices } from "@/components/ui/choices";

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
        <p className="text-sm text-muted">Booking fees collected online and what Kadao keeps. Fares are cash to drivers and are not Kadao sales.</p>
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

      <AdminTable label="Transactions" className="min-w-[56rem]">
        <TableHeader className={adminTableHeader}>
          <TableRow>
            <TableHead scope="col" className="px-5 py-4 sm:px-8">When (Manila)</TableHead>
            <TableHead scope="col" className="px-4 py-4">Customer</TableHead>
            <TableHead scope="col" className="px-4 py-4">Booking</TableHead>
            <TableHead scope="col" className="px-4 py-4">Method</TableHead>
            <TableHead scope="col" className="px-4 py-4 text-right">Fee</TableHead>
            <TableHead scope="col" className="px-4 py-4">Outcome</TableHead>
            <TableHead scope="col" className="px-5 py-4 text-right sm:px-8">Kadao revenue</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={adminTableRows}>
          {rows.map((r) => (
            <TableRow key={r._id} className="hover:bg-slate-50">
              <TableCell className="whitespace-nowrap px-5 py-4 text-muted sm:px-8">{manilaDateTime(r.at)}</TableCell>
              <TableCell className="px-4 py-4 font-semibold text-ink">{r.customer}</TableCell>
              <TableCell className="px-4 py-4">
                <p className="text-ink">{r.item}</p>
                <p className="text-xs capitalize text-muted">{r.kind ?? "—"}{r.bookingStatus ? ` · ${r.bookingStatus.replace("_", " ")}` : ""}</p>
              </TableCell>
              <TableCell className="px-4 py-4">
                <p className="text-ink">{METHOD_LABEL[r.method]}</p>
                <p className="font-mono text-[11px] text-muted" title="Payment reference (shortened)">{r.reference}</p>
              </TableCell>
              <TableCell className="px-4 py-4 text-right tabular-nums">
                <p className="font-bold text-ink">{peso(r.fee)}</p>
                {r.creditApplied > 0 ? <p className="text-xs text-muted">{peso(r.creditApplied)} credit</p> : null}
              </TableCell>
              <TableCell className="px-4 py-4"><Pill tone={STATE[r.state]?.tone ?? "neutral"}>{STATE[r.state]?.label ?? r.state}</Pill></TableCell>
              <TableCell className="px-5 py-4 text-right font-semibold tabular-nums sm:px-8">{r.revenue ? peso(r.revenue) : "—"}</TableCell>
            </TableRow>
          ))}
          {!rows.length ? (
            <TableRow><TableCell colSpan={7} className="px-5 py-8 text-sm text-muted sm:px-8">
              {pageStatus === "LoadingFirstPage" ? "Loading transactions…" : pageStatus === "Exhausted" ? (search || method || narrowed ? "No payments match these filters." : "No payments yet.") : "No matches in the payments checked so far."}
            </TableCell></TableRow>
          ) : null}
        </TableBody>
      </AdminTable>
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="transactions" searching={Boolean(search.trim())} />
    </Card>
  );
}
