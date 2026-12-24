"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import type { FunctionReturnType } from "convex/server";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { StatementLines, StatementTotals } from "@/features/restaurants/restaurant-payouts";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, dataColumns } from "@/components/ui/data-table";

/**
 * P2-15: every restaurant's and resort's money on Kadao. Send a payout (released shares not paid yet, minus
 * what the business owes: claim refunds, guest pick-ups), record a direct payment to Kadao, or pause payouts. Staff send the money
 * from Kadao's wallet or bank and record its reference here.
 */
export function PayoutsPanel() {
  const rows = useQuery(api.payouts.overview, {});
  const [open, setOpen] = useState<string | null>(null);
  if (rows === undefined) return <PageLoading />;
  const owed = rows.reduce((s, r) => s + Math.max(0, r.totals.pending), 0);

  return (
    <div className="space-y-6">
      <Section variant="admin" title="Business payouts" count={rows.length}>
        <p className="mb-4 text-sm text-muted">
          Waiting to be paid in total: <b className="tabular-nums text-ink">{pesoExact(owed)}</b>. Open a business, send the money from Kadao&apos;s wallet or bank, then record it here.
          No tax is taken off.
        </p>
        {rows.length === 0 ? <p className="text-sm text-muted">No restaurant, resort or guide has money on Kadao yet.</p> : (
          <PayoutTable rows={rows} open={open} setOpen={setOpen} />
        )}
      </Section>
      {open ? <BusinessPayout key={open} row={rows.find((r) => r._id === open)!} /> : null}
    </div>
  );
}

type Business = NonNullable<FunctionReturnType<typeof api.payouts.overview>>[number];
const payoutCol = dataColumns<Business>();
const KIND_LABEL: Record<string, string> = { restaurant: "Restaurant", resort: "Stay", guide: "Guide" };
const money = (className = "tabular-nums") => ({ align: "right" as const, className });

function PayoutTable({ rows, open, setOpen }: { rows: Business[]; open: string | null; setOpen: (id: string | null) => void }) {
  const columns = useMemo(() => payoutCol.columns([
    payoutCol.accessor("name", {
      header: "Business",
      cell: ({ row: { original: r } }) => (
        <>
          <span className="font-semibold">{r.name}</span> <span className="text-xs text-muted">{KIND_LABEL[r.kind] ?? r.kind}</span>
          <span className="mt-1 flex flex-wrap gap-1">
            {r.paused ? <Pill tone="danger">Paused</Pill> : null}
            {r.openDisputes ? <Pill tone="warning">{r.openDisputes} open dispute{r.openDisputes === 1 ? "" : "s"}</Pill> : null}
            {!r.hasAccount ? <Pill>No payout account</Pill> : null}
            {r.accountOnHoldUntil ? <Pill tone="warning">Account changed · on hold until {holdLabel(r.accountOnHoldUntil)}</Pill> : null}
            {!r.totals.reconciles ? <Pill tone="danger">Does not balance</Pill> : null}
          </span>
        </>
      ),
    }),
    payoutCol.accessor((r) => r.totals.earned, { id: "earned", header: "Earned", meta: money(), cell: ({ getValue }) => pesoExact(getValue()) }),
    payoutCol.accessor((r) => r.totals.deductions, { id: "deductions", header: "Owed to Kadao", meta: money(), cell: ({ getValue }) => getValue() ? `−${pesoExact(getValue())}` : "—" }),
    payoutCol.accessor((r) => r.totals.paidOut, { id: "paidOut", header: "Paid out", meta: money(), cell: ({ getValue }) => pesoExact(getValue()) }),
    payoutCol.accessor((r) => r.totals.pending, {
      id: "pending", header: "Waiting", meta: money("font-bold tabular-nums"),
      cell: ({ getValue }) => <span className={getValue() < 0 ? "text-danger" : undefined}>{pesoExact(getValue())}</span>,
    }),
    payoutCol.accessor((r) => r.totals.held, { id: "held", header: "Held", meta: money("tabular-nums text-muted"), cell: ({ getValue }) => pesoExact(getValue()) }),
    payoutCol.accessor((r) => r.lastPayout?.at, { id: "last", header: "Last payout", sortUndefined: "last", meta: { className: "text-xs text-muted" }, cell: ({ row: { original: r } }) => r.lastPayout ? `${pesoExact(r.lastPayout.amount)} · ${manilaDateTime(r.lastPayout.at)}` : "—" }),
    payoutCol.display({
      id: "open", header: () => <span className="sr-only">Statement</span>,
      cell: ({ row: { original: r } }) => <Button type="button" variant="outline" onClick={() => setOpen(open === r._id ? null : r._id)} aria-expanded={open === r._id}>{open === r._id ? "Close" : "Open"}</Button>,
    }),
  ]), [open, setOpen]);
  return (
    <DataTable label="Business payouts" data={rows} columns={columns} getRowId={(r) => r._id} empty="No businesses."
      className="w-full min-w-[48rem] [&_td]:py-2" bodyClassName="divide-y divide-line" rowClassName={() => "align-top"} />
  );
}

function BusinessPayout({ row }: { row: NonNullable<ReturnType<typeof useQuery<typeof api.payouts.overview>>>[number] }) {
  const business = row.business;
  const s = useQuery(api.payouts.statement, { business });
  const send = useMutation(api.payouts.send);
  const setPaused = useMutation(api.payouts.setPaused);
  const recordDirect = useMutation(api.payouts.recordDirectPayment);
  const [direct, setDirect] = useState<{ method: "cash" | "gcash" | "maya" | "bank"; reference: string }>({ method: "gcash", reference: "" });
  const { error, pending, run } = useAction();
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  if (!s) return <PageLoading />;
  const canSend = !s.paused && !!s.account && !s.accountOnHoldUntil && s.totals.pending > 0;

  return (
    <div className="space-y-6">
      <Section variant="admin" title={`${s.business.name}: payout`}>
        <div className="space-y-3">
          <p className="text-sm">{s.sendTo ? `Payout account: ${s.sendTo.method.toUpperCase()} · ${s.sendTo.accountName} · ${s.sendTo.accountNumber}` : "The business has not set a payout account yet."}</p>
          {row.openDisputes ? <Alert>{`${row.openDisputes} claim${row.openDisputes === 1 ? " is" : "s are"} waiting for a decision on Complaints. Consider pausing payouts until it is decided.`}</Alert> : null}
          {error ? <Alert>{error}</Alert> : null}
          {sent ? <p role="status" className="text-sm font-semibold text-success">{sent}</p> : null}
          {canSend ? (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const r = await send({ business, amount: s.totals.pending, reference });
                setSent(`Recorded ${pesoExact(r.amount)} sent · ${r.reference}`);
                setReference("");
              });
            }}>
              <p className="w-full text-sm">First send <b className="tabular-nums">{pesoExact(s.totals.pending)}</b> to the account above from Kadao&apos;s wallet or bank. Then record the transfer here; the owner is told.</p>
              <label className="grid min-w-56 flex-1 gap-1 text-sm font-semibold">
                Transfer reference
                <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} placeholder="e.g. GCash ref 1234 5678 9012" />
              </label>
              <Button type="submit" disabled={pending || reference.trim().length < 3}>{pending ? "Saving…" : `Record payout · ${pesoExact(s.totals.pending)}`}</Button>
            </form>
          ) : <p className="text-sm text-muted">Nothing can be paid out now.</p>}
          {s.owedTotal > 0 ? (
            <form className="flex flex-wrap items-end gap-2 border-t border-line pt-3" onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await recordDirect({ business, amount: s.owedTotal, method: direct.method, reference: direct.reference });
                setSent(`Recorded ${pesoExact(s.owedTotal)} paid to Kadao · ${direct.reference.trim()}`);
                setDirect({ ...direct, reference: "" });
              });
            }}>
              <p className="w-full text-sm">{s.business.name} owes Kadao {pesoExact(s.owedTotal)}{s.totals.pending < 0 ? ", more than it has waiting" : ""}. It is taken from the next payout, or record here that they paid Kadao directly.</p>
              <label className="grid gap-1 text-sm font-semibold">
                Paid by
                <Select value={direct.method} onValueChange={(v) => setDirect({ ...direct, method: v as typeof direct.method })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
                  <SelectItem value="gcash">GCash</SelectItem><SelectItem value="maya">Maya</SelectItem><SelectItem value="bank">Bank transfer</SelectItem><SelectItem value="cash">Cash</SelectItem>
                </SelectContent></Select>
              </label>
              <label className="grid min-w-56 flex-1 gap-1 text-sm font-semibold">
                Reference
                <Input value={direct.reference} onChange={(e) => setDirect({ ...direct, reference: e.target.value })} maxLength={80} placeholder="e.g. GCash ref 1234 5678 9012" />
              </label>
              <Button type="submit" variant="outline" disabled={pending || direct.reference.trim().length < 3}>Record payment · {pesoExact(s.owedTotal)}</Button>
            </form>
          ) : null}
          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            {s.paused ? (
              <>
                <span className="text-sm">Paused: {s.paused.reason}</span>
                <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => setPaused({ business, paused: false }))}>Resume payouts</Button>
              </>
            ) : (
              <>
                <label className="grid min-w-56 flex-1 gap-1 text-sm font-semibold">
                  Pause payouts, reason
                  <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Open dispute on order R-7K2Q" />
                </label>
                <Button type="button" variant="destructive" disabled={pending || reason.trim().length < 3} onClick={() => void run(async () => {
                  await setPaused({ business, paused: true, reason });
                  setReason("");
                })}>Pause</Button>
              </>
            )}
          </div>
        </div>
      </Section>
      <StatementTotals s={s} />
      <StatementLines business={business} />
    </div>
  );
}

const holdLabel = (at: number) => new Date(at).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
