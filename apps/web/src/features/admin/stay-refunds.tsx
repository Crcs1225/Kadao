"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Alert, btn, field, Pill } from "@/components/ui/console-ui";
import { useKeyedMutation } from "@/lib/keyed-mutation";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { AdminTable, adminFilterPill, adminTableHeader, adminTableRows } from "./admin-table";
import { useAction } from "./use-action";

type Status = "requested" | "approved" | "rejected";
type Row = FunctionReturnType<typeof api.stayRefunds.queue>[number];
const METHOD = { gcash: "GCash", maya: "Maya", card: "Card" } as const;

/**
 * Q22: guests asking for a paid stay deposit back. Call the guest and the place, then approve (the
 * whole charge goes back, the stay is cancelled) or reject with a reason the guest sees.
 */
export function StayRefunds() {
  const [status, setStatus] = useState<Status>("requested");
  const rows = useQuery(api.stayRefunds.queue, { status });
  const [answer, setAnswer] = useState<{ r: Row; approve: boolean } | null>(null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-5 pt-5 sm:px-8">
        {(["requested", "approved", "rejected"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} className={adminFilterPill(status === s)} onClick={() => setStatus(s)}>
            {{ requested: "Waiting for a decision", approved: "Approved", rejected: "Rejected" }[s]}
          </button>
        ))}
      </div>
      <p className="px-5 pt-3 text-sm text-muted sm:px-8">Call the guest and the place before deciding. Approving sends the whole payment back to how the guest paid and cancels the stay.</p>
      <AdminTable label="Stay refund requests" className="min-w-[60rem]">
        <thead className={adminTableHeader}>
          <tr>
            <th scope="col" className="px-5 py-4 sm:px-8">Guest</th>
            <th scope="col" className="px-4 py-4">Stay</th>
            <th scope="col" className="px-4 py-4 text-right">Paid</th>
            <th scope="col" className="px-4 py-4">Reason</th>
            <th scope="col" className="px-5 py-4 text-right sm:px-8">{status === "requested" ? "Decision" : "Note"}</th>
          </tr>
        </thead>
        <tbody className={adminTableRows}>
          {(rows ?? []).map((r) => (
            <tr key={r._id} className="align-top hover:bg-slate-50">
              <td className="px-5 py-4 sm:px-8">
                <p className="font-semibold text-ink">{r.guest.name}</p>
                <p className="text-xs text-muted">{[r.guest.phone, r.guest.email].filter(Boolean).join(" · ") || "No contact details"}</p>
                <p className="mt-1 text-xs text-muted">Asked {manilaDateTime(r._creationTime)}</p>
              </td>
              <td className="px-4 py-4">
                <p className="font-semibold text-ink">{r.place.name}</p>
                {r.stay ? <p className="text-xs text-muted">{r.stay.checkIn} → {r.stay.checkOut}{r.stay.guests ? ` · ${r.stay.guests} guests` : ""}</p> : null}
                {r.place.phone ? <a href={`tel:${r.place.phone.replace(/\s/g, "")}`} className="text-xs font-semibold text-primary hover:underline">Call the place</a> : <p className="text-xs text-muted">No phone for the place</p>}
              </td>
              <td className="px-4 py-4 text-right tabular-nums">
                {r.payment ? (
                  <>
                    <p className="font-bold text-ink">{pesoExact(r.payment.charged + r.payment.creditApplied)}</p>
                    <p className="text-xs text-muted">deposit {pesoExact(r.payment.deposit)} + fee {pesoExact(r.payment.fee)}</p>
                    <p className="text-xs text-muted">{METHOD[r.payment.method]}{r.payment.creditApplied ? ` + ${pesoExact(r.payment.creditApplied)} credit` : ""}</p>
                  </>
                ) : "—"}
              </td>
              <td className="max-w-xs break-words px-4 py-4 text-sm">{r.reason}</td>
              <td className="px-5 py-4 text-right sm:px-8">
                {status === "requested" ? (
                  <span className="inline-flex flex-wrap justify-end gap-2">
                    <button type="button" className={btn.primary} onClick={() => setAnswer({ r, approve: true })}>Approve refund</button>
                    <button type="button" className={btn.outline} onClick={() => setAnswer({ r, approve: false })}>Reject</button>
                  </span>
                ) : (
                  <span className="block max-w-xs text-left text-sm">
                    <Pill tone={status === "approved" ? "success" : "neutral"}>{status === "approved" ? "Refunded" : "Rejected"}</Pill>
                    <span className="mt-1 block text-muted">{r.note}</span>
                  </span>
                )}
              </td>
            </tr>
          ))}
          {!rows?.length ? (
            <tr><td colSpan={5} className="px-5 py-8 text-sm text-muted sm:px-8">{rows === undefined ? "Loading requests…" : status === "requested" ? "No refund requests waiting." : "Nothing here yet."}</td></tr>
          ) : null}
        </tbody>
      </AdminTable>
      {answer ? <DecideDialog r={answer.r} approve={answer.approve} onClose={() => setAnswer(null)} /> : null}
    </>
  );
}

function DecideDialog({ r, approve, onClose }: { r: Row; approve: boolean; onClose: () => void }) {
  const approveRefund = useKeyedMutation(api.stayRefunds.approve);
  const reject = useMutation(api.stayRefunds.reject);
  const { error, pending, run } = useAction();
  const [note, setNote] = useState("");
  const total = r.payment ? r.payment.charged + r.payment.creditApplied : 0;
  const submit = async () => {
    const ok = await run(() => (approve ? approveRefund({ requestId: r._id, note }) : reject({ requestId: r._id, note })));
    if (ok) onClose();
  };
  return (
    <AdminDialog title={approve ? `Refund ${pesoExact(total)} to ${r.guest.name}` : "Reject the refund request"} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {approve
            ? `The whole payment goes back to the guest's ${r.payment ? METHOD[r.payment.method] : "payment method"}${r.payment?.creditApplied ? " (credit used comes back as credit)" : ""}, the stay at ${r.place.name} is cancelled and the room is free again. Both sides are told.`
            : `The deposit stays with ${r.place.name} and the stay goes ahead. The guest sees your reason.`}
        </p>
        {error ? <Alert>{error}</Alert> : null}
        <label className="block text-sm font-semibold">
          {approve ? "Note for the guest and the place" : "Reason shown to the guest"}
          <textarea className={`${field} mt-1 h-24 py-2`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoFocus
            placeholder={approve ? "e.g. The place agreed to a full refund." : "e.g. The place's policy keeps the deposit for cancellations the day before."} />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.outline} disabled={pending} onClick={onClose}>Back</button>
          <button type="button" className={approve ? btn.primary : btn.danger} disabled={pending || note.trim().length < 3} onClick={() => void submit()}>
            {pending ? "Saving…" : approve ? "Approve refund" : "Reject"}
          </button>
        </div>
      </div>
    </AdminDialog>
  );
}
