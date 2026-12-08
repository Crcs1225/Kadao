"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Pill, Section, TableScroll } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { useAction } from "./use-action";

type Method = "cash" | "gcash" | "maya" | "bank";
const METHODS: { value: Method; label: string }[] = [
  { value: "cash", label: "Cash" }, { value: "gcash", label: "GCash" }, { value: "maya", label: "Maya" }, { value: "bank", label: "Bank" },
];

/** Drivers' share of booking fees: what each is owed and recording a payment made outside Kadao. */
export function DriverFeeShares() {
  const rows = useQuery(api.driverSettlements.overview, {});
  const record = useMutation(api.driverSettlements.record);
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState<Id<"drivers"> | null>(null);
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  const [done, setDone] = useState<string | null>(null);
  if (rows === undefined) return <PageLoading />;
  const owed = rows.reduce((s, r) => s + r.owed, 0);

  return (
    <Section variant="admin" title="Driver earnings" count={rows.length}>
      <p className="mb-4 text-sm text-muted">
        What Kadao owes drivers for completed and no-show trips (fare less commission, plus their part of the fee; pay weekly), in total: <b className="tabular-nums text-ink">{pesoExact(owed)}</b>.
        Pay it outside Kadao (cash at the terminal, GCash, Maya or bank), then record it here with its reference. Drivers are paid weekly.
      </p>
      {error ? <Alert>{error}</Alert> : null}
      {done ? <p role="status" className="mb-3 text-sm font-semibold text-success">{done}</p> : null}
      {rows.length === 0 ? <p className="text-sm text-muted">No driver has earnings yet.</p> : (
        <TableScroll label="Driver earnings">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs uppercase text-muted">
              <tr><th className="py-2">Driver</th><th className="text-right">Owed</th><th className="text-right">Trips</th><th className="text-right">Paid so far</th><th>Last payment</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.driverId} className="align-top">
                  <td className="py-2"><span className="font-semibold">{r.name}</span> <span className="text-xs text-muted">{r.plate} · license {r.licenseNo}</span>
                    {r.status !== "approved" ? <span className="ml-1"><Pill>{r.status}</Pill></span> : null}
                  </td>
                  <td className="text-right font-bold tabular-nums">{pesoExact(r.owed)}</td>
                  <td className="text-right tabular-nums">{r.trips}</td>
                  <td className="text-right tabular-nums text-muted">{pesoExact(r.settled)}</td>
                  <td className="text-xs text-muted">{r.last ? `${pesoExact(r.last.amount)} · ${r.last.method} · ${r.last.reference} · ${manilaDateTime(r.last.at)}` : "—"}</td>
                  <td>
                    {open === r.driverId ? (
                      <form className="grid gap-2" onSubmit={(e) => {
                        e.preventDefault();
                        void run(async () => {
                          await record({ driverId: r.driverId, amount: r.owed, method, reference });
                          setDone(`Recorded ${pesoExact(r.owed)} to ${r.name}.`);
                          setOpen(null);
                          setReference("");
                        });
                      }}>
                        <select aria-label="How it was paid" className={`${field} h-9`} value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                          {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                        <input aria-label="Reference" className={`${field} h-9`} placeholder="Reference or receipt no." value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
                        <span className="flex gap-2">
                          <button type="submit" className={btn.primary} disabled={pending || reference.trim().length < 3}>{pending ? "Saving…" : `Record ${pesoExact(r.owed)}`}</button>
                          <button type="button" className={btn.outline} onClick={() => setOpen(null)}>Cancel</button>
                        </span>
                      </form>
                    ) : (
                      <button type="button" className={btn.outline} disabled={r.owed <= 0} onClick={() => { setOpen(r.driverId); setDone(null); }}>Record payment</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </Section>
  );
}
