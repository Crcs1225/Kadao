"use client";

import { api } from "@kadao/backend/api";
import { dayText } from "@kadao/core";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import type { FunctionReturnType } from "convex/server";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { manilaDate, manilaDateTime, manilaToday, pesoExact } from "@/lib/format";

import { useAction } from "./use-action";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DataTable, dataColumns } from "@/components/ui/data-table";

type Share = FunctionReturnType<typeof api.driverSettlements.payday>["drivers"][number];
const shareCol = dataColumns<Share>();
type Method = "cash" | "gcash" | "maya" | "bank";
const STATUS_LABEL: Record<string, string> = { pending: "Waiting for approval", suspended: "Suspended", rejected: "Rejected" };
const ACCOUNT_LABEL = { gcash: "GCash", maya: "Maya", bank: "Bank" } as const;

/**
 * Weekly driver pay (P1-16): what each driver is due for finished pay weeks (Monday to Sunday),
 * where to send it, and recording the payment with its reference.
 */
export function DriverFeeShares() {
  const data = useQuery(api.driverSettlements.payday, { onDate: manilaToday() });
  const record = useMutation(api.driverSettlements.record);
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState<Id<"drivers"> | null>(null);
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const columns = useMemo(() => shareCol.columns([
    shareCol.accessor("name", {
      header: "Driver",
      cell: ({ row: { original: r } }) => (
        <>
          <span className="font-semibold">{r.name}</span> <span className="text-xs text-muted">{r.plate} · license {r.licenseNo || "—"}</span>
          {r.status !== "approved" ? <span className="ml-1"><Pill tone="warning">{STATUS_LABEL[r.status] ?? r.status}</Pill></span> : null}
        </>
      ),
    }),
    shareCol.accessor("due", {
      header: "Due now", meta: { align: "right", className: "font-bold tabular-nums" },
      cell: ({ row: { original: r } }) => <>{pesoExact(r.due)}<span className="block text-xs font-normal text-muted">{r.dueTrips} trip{r.dueTrips === 1 ? "" : "s"}</span></>,
    }),
    shareCol.accessor("upcoming", { header: "Next payday", meta: { align: "right", className: "tabular-nums text-muted" }, cell: ({ getValue }) => pesoExact(getValue()) }),
    shareCol.display({
      id: "sendTo", header: "Send to", meta: { className: "text-xs" },
      cell: ({ row: { original: r } }) => (
        <>
          {r.account ? <><span className="font-semibold">{ACCOUNT_LABEL[r.account.method]}</span> {r.account.accountNumber}<span className="block text-muted">{r.account.accountName}</span></> : <span className="text-muted">No account yet: pay in cash</span>}
          {r.accountOnHoldUntil !== null ? <span className="mt-1 block"><Pill tone="warning">Changed: on hold until {manilaDateTime(r.accountOnHoldUntil)}</Pill></span> : null}
        </>
      ),
    }),
    shareCol.accessor((r) => r.last?.at, { id: "last", header: "Last payment", sortUndefined: "last", meta: { className: "text-xs text-muted" }, cell: ({ row: { original: r } }) => r.last ? `${pesoExact(r.last.amount)} · ${r.last.method} · ${r.last.reference} · ${manilaDateTime(r.last.at)}` : "—" }),
    shareCol.display({
      id: "record", header: () => <span className="sr-only">Record payment</span>,
      cell: ({ row: { original: r } }) => {
        const onHold = r.accountOnHoldUntil !== null;
        return open === r.driverId ? (
          <form className="grid gap-2" onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await record({ driverId: r.driverId, amount: r.due, method, reference });
              setDone(`Recorded ${pesoExact(r.due)} to ${r.name}.`);
              setOpen(null);
              setReference("");
            });
          }}>
            <Select value={method} onValueChange={(v) => setMethod(v as Method)}><SelectTrigger aria-label="How it was paid" className="h-9"><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="cash">Cash</SelectItem>
              {r.account && !onHold ? <SelectItem value={r.account.method}>{ACCOUNT_LABEL[r.account.method]} {r.account.accountNumber}</SelectItem> : null}
            </SelectContent></Select>
            <Input aria-label="Reference" className="h-9" placeholder="Reference or receipt no." value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
            <span className="flex gap-2">
              <Button type="submit" disabled={pending || reference.trim().length < 3}>{pending ? "Saving…" : `Record ${pesoExact(r.due)}`}</Button>
              <Button type="button" variant="outline" onClick={() => setOpen(null)}>Cancel</Button>
            </span>
          </form>
        ) : (
          <Button type="button" variant="outline" disabled={r.due <= 0} onClick={() => {
            setOpen(r.driverId); setDone(null);
            setMethod(r.account && !onHold ? r.account.method : "cash");
          }}>Record payment</Button>
        );
      },
    }),
  ]), [open, method, reference, pending, run, record]);
  if (data === undefined) return <PageLoading />;
  const { drivers: rows, totals } = data;

  return (
    <Section variant="admin" title="Driver weekly pay" count={rows.length}>
      <p className="mb-2 text-sm text-muted">
        Drivers are paid every Monday for the week before (Monday to Sunday). Send each driver what is due to their own account, then record it here with the reference.
        This week&apos;s trips are paid on {dayText(manilaDate(data.nextPayday), true)}.
      </p>
      <dl className="mb-4 grid gap-2 text-sm sm:grid-cols-4">
        <div><dt className="text-muted">Due now</dt><dd className="text-lg font-bold tabular-nums text-ink">{pesoExact(totals.due)}</dd></div>
        <div><dt className="text-muted">Next payday</dt><dd className="font-semibold tabular-nums">{pesoExact(totals.upcoming)}</dd></div>
        <div><dt className="text-muted">Paid so far</dt><dd className="font-semibold tabular-nums">{pesoExact(totals.settled)}</dd></div>
        <div><dt className="text-muted">Earned in all</dt><dd className="font-semibold tabular-nums">{pesoExact(totals.earned)}</dd></div>
      </dl>
      {error ? <Alert>{error}</Alert> : null}
      {done ? <p role="status" className="mb-3 text-sm font-semibold text-success">{done}</p> : null}
      {rows.length === 0 ? <p className="text-sm text-muted">No driver has earnings yet.</p> : (
        <DataTable label="Driver weekly pay" data={rows} columns={columns} getRowId={(r) => r.driverId} empty="No drivers."
          className="w-full min-w-[46rem] [&_td]:py-2" bodyClassName="divide-y divide-line" rowClassName={() => "align-top"} />
      )}
    </Section>
  );
}
