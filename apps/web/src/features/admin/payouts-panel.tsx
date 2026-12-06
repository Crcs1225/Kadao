"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Pill, Section, TableScroll } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { StatementLines, StatementTotals } from "@/features/restaurants/restaurant-payouts";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { useAction } from "./use-action";

/**
 * P2-15: every restaurant's money on Kadao. Send a payout (released shares not paid yet, minus
 * claim refunds owed), or pause payouts during a dispute. Demo gateway: payouts are recorded with a
 * DEMO reference; the real gateway sends them.
 */
export function PayoutsPanel() {
  const rows = useQuery(api.payouts.overview, {});
  const [open, setOpen] = useState<Id<"restaurants"> | null>(null);
  if (rows === undefined) return <PageLoading />;
  const owed = rows.reduce((s, r) => s + Math.max(0, r.totals.pending), 0);

  return (
    <div className="space-y-6">
      <Section variant="admin" title="Restaurant payouts" count={rows.length}>
        <p className="mb-4 text-sm text-muted">
          Waiting to be paid in total: <b className="tabular-nums text-ink">{pesoExact(owed)}</b>. The payout schedule is still to agree with the restaurants;
          until then, send payouts here. Withholding tax is not applied yet (Q18).
        </p>
        {rows.length === 0 ? <p className="text-sm text-muted">No restaurant has money on Kadao yet.</p> : (
          <TableScroll label="Restaurant payouts">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr><th className="py-2">Restaurant</th><th className="text-right">Earned</th><th className="text-right">Refunds</th><th className="text-right">Paid out</th><th className="text-right">Waiting</th><th className="text-right">Held</th><th>Last payout</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r._id} className="align-top">
                    <td className="py-2">
                      <span className="font-semibold">{r.name}</span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        {r.paused ? <Pill tone="danger">Paused</Pill> : null}
                        {r.openDisputes ? <Pill tone="warning">{r.openDisputes} open dispute{r.openDisputes === 1 ? "" : "s"}</Pill> : null}
                        {!r.hasAccount ? <Pill>No payout account</Pill> : null}
                        {r.accountOnHoldUntil ? <Pill tone="warning">Account changed · on hold until {holdLabel(r.accountOnHoldUntil)}</Pill> : null}
                        {!r.totals.reconciles ? <Pill tone="danger">Does not balance</Pill> : null}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">{pesoExact(r.totals.earned)}</td>
                    <td className="text-right tabular-nums">{r.totals.deductions ? `−${pesoExact(r.totals.deductions)}` : "—"}</td>
                    <td className="text-right tabular-nums">{pesoExact(r.totals.paidOut)}</td>
                    <td className={`text-right font-bold tabular-nums ${r.totals.pending < 0 ? "text-danger" : ""}`}>{pesoExact(r.totals.pending)}</td>
                    <td className="text-right tabular-nums text-muted">{pesoExact(r.totals.held)}</td>
                    <td className="text-xs text-muted">{r.lastPayout ? `${pesoExact(r.lastPayout.amount)} · ${manilaDateTime(r.lastPayout.at)}` : "—"}</td>
                    <td><button type="button" className={btn.outline} onClick={() => setOpen(open === r._id ? null : r._id)} aria-expanded={open === r._id}>{open === r._id ? "Close" : "Open"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Section>
      {open ? <RestaurantPayout key={open} restaurantId={open} row={rows.find((r) => r._id === open)!} /> : null}
    </div>
  );
}

function RestaurantPayout({ restaurantId, row }: { restaurantId: Id<"restaurants">; row: NonNullable<ReturnType<typeof useQuery<typeof api.payouts.overview>>>[number] }) {
  const s = useQuery(api.payouts.statement, { restaurantId });
  const send = useMutation(api.payouts.send);
  const setPaused = useMutation(api.payouts.setPaused);
  const { error, pending, run } = useAction();
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  if (!s) return <PageLoading />;
  const canSend = !s.paused && !!s.account && !s.accountOnHoldUntil && s.totals.pending > 0;

  return (
    <div className="space-y-6">
      <Section variant="admin" title={`${s.restaurant.name}: payout`}>
        <div className="space-y-3">
          <p className="text-sm">{s.account ? `Payout account: ${s.account.method.toUpperCase()} · ${s.account.accountName} · ${s.account.accountNumber}` : "The restaurant has not set a payout account yet."}</p>
          {row.openDisputes ? <Alert>{`${row.openDisputes} claim${row.openDisputes === 1 ? " is" : "s are"} waiting for a decision on Disputes. Consider pausing payouts until it is decided.`}</Alert> : null}
          {error ? <Alert>{error}</Alert> : null}
          {sent ? <p role="status" className="text-sm font-semibold text-success">{sent}</p> : null}
          <div className="flex flex-wrap items-end gap-2">
            {confirming ? (
              <>
                <span className="text-sm">Send {pesoExact(s.totals.pending)} to {s.account?.accountNumber}?</span>
                <button type="button" className={btn.primary} disabled={pending} onClick={() => void run(async () => {
                  const r = await send({ restaurantId });
                  setSent(`Sent ${pesoExact(r.amount)} · ${r.reference}`);
                  setConfirming(false);
                })}>{pending ? "Sending…" : "Yes, send"}</button>
                <button type="button" className={btn.outline} onClick={() => setConfirming(false)}>Cancel</button>
              </>
            ) : (
              <button type="button" className={btn.primary} disabled={!canSend} onClick={() => setConfirming(true)}>Send payout · {pesoExact(Math.max(0, s.totals.pending))}</button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            {s.paused ? (
              <>
                <span className="text-sm">Paused: {s.paused.reason}</span>
                <button type="button" className={btn.outline} disabled={pending} onClick={() => void run(() => setPaused({ restaurantId, paused: false }))}>Resume payouts</button>
              </>
            ) : (
              <>
                <label className="grid min-w-56 flex-1 gap-1 text-sm font-semibold">
                  Pause payouts, reason
                  <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Open dispute on order R-7K2Q" />
                </label>
                <button type="button" className={btn.danger} disabled={pending || reason.trim().length < 3} onClick={() => void run(async () => {
                  await setPaused({ restaurantId, paused: true, reason });
                  setReason("");
                })}>Pause</button>
              </>
            )}
          </div>
        </div>
      </Section>
      <StatementTotals s={s} />
      <StatementLines restaurantId={restaurantId} />
    </div>
  );
}

const holdLabel = (at: number) => new Date(at).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
