"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Pill, Section, TableScroll } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { manilaDate, manilaDateTime, manilaToday, pesoExact } from "@/lib/format";

import { useAction } from "./use-action";

type Method = "cash" | "gcash" | "maya" | "bank";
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
  if (data === undefined) return <PageLoading />;
  const { drivers: rows, totals } = data;

  return (
    <Section variant="admin" title="Driver weekly pay" count={rows.length}>
      <p className="mb-2 text-sm text-muted">
        Drivers are paid every Monday for the week before (Monday to Sunday). Send each driver what is due to their own account, then record it here with the reference.
        This week&apos;s trips are paid on {manilaDate(data.nextPayday)}.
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
        <TableScroll label="Driver weekly pay">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className="text-xs uppercase text-muted">
              <tr><th className="py-2">Driver</th><th className="text-right">Due now</th><th className="text-right">Next payday</th><th>Send to</th><th>Last payment</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const onHold = r.accountOnHoldUntil !== null;
                return (
                  <tr key={r.driverId} className="align-top">
                    <td className="py-2"><span className="font-semibold">{r.name}</span> <span className="text-xs text-muted">{r.plate} · license {r.licenseNo || "—"}</span>
                      {r.status !== "approved" ? <span className="ml-1"><Pill>{r.status}</Pill></span> : null}
                    </td>
                    <td className="text-right font-bold tabular-nums">{pesoExact(r.due)}<span className="block text-xs font-normal text-muted">{r.dueTrips} trip{r.dueTrips === 1 ? "" : "s"}</span></td>
                    <td className="text-right tabular-nums text-muted">{pesoExact(r.upcoming)}</td>
                    <td className="text-xs">
                      {r.account ? <><span className="font-semibold">{ACCOUNT_LABEL[r.account.method]}</span> {r.account.accountNumber}<span className="block text-muted">{r.account.accountName}</span></> : <span className="text-muted">No account yet: pay in cash</span>}
                      {onHold ? <span className="mt-1 block"><Pill tone="warning">Changed: on hold until {manilaDateTime(r.accountOnHoldUntil!)}</Pill></span> : null}
                    </td>
                    <td className="text-xs text-muted">{r.last ? `${pesoExact(r.last.amount)} · ${r.last.method} · ${r.last.reference} · ${manilaDateTime(r.last.at)}` : "—"}</td>
                    <td>
                      {open === r.driverId ? (
                        <form className="grid gap-2" onSubmit={(e) => {
                          e.preventDefault();
                          void run(async () => {
                            await record({ driverId: r.driverId, amount: r.due, method, reference });
                            setDone(`Recorded ${pesoExact(r.due)} to ${r.name}.`);
                            setOpen(null);
                            setReference("");
                          });
                        }}>
                          <select aria-label="How it was paid" className={`${field} h-9`} value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                            <option value="cash">Cash</option>
                            {r.account && !onHold ? <option value={r.account.method}>{ACCOUNT_LABEL[r.account.method]} {r.account.accountNumber}</option> : null}
                          </select>
                          <input aria-label="Reference" className={`${field} h-9`} placeholder="Reference or receipt no." value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
                          <span className="flex gap-2">
                            <button type="submit" className={btn.primary} disabled={pending || reference.trim().length < 3}>{pending ? "Saving…" : `Record ${pesoExact(r.due)}`}</button>
                            <button type="button" className={btn.outline} onClick={() => setOpen(null)}>Cancel</button>
                          </span>
                        </form>
                      ) : (
                        <button type="button" className={btn.outline} disabled={r.due <= 0} onClick={() => {
                          setOpen(r.driverId); setDone(null);
                          setMethod(r.account && !onHold ? r.account.method : "cash");
                        }}>Record payment</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      )}
    </Section>
  );
}
