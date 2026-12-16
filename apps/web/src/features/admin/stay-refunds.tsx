"use client";

import { countOf, dayRange } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Alert, Pill } from "@/components/ui/console-ui";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { fareCentavos } from "./money-input";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { AdminLoadMore } from "./admin-pagination";
import { useAction } from "./use-action";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Choice, Choices } from "@/components/ui/choices";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

type Status = "requested" | "approved" | "rejected";
type Row = FunctionReturnType<typeof api.stayRefunds.queue>[number];
const METHOD = { gcash: "GCash", maya: "Maya", card: "Card" } as const;

/**
 * Q22: guests asking for a paid stay deposit back. Call the guest and the place, then approve (the
 * whole charge goes back, the stay is cancelled) or reject with a reason the guest sees.
 */
export function StayRefunds() {
  const [status, setStatus] = useState<Status>("requested");
  const waiting = useQuery(api.stayRefunds.queue, status === "requested" ? { status } : "skip");
  const decided = usePaginatedQuery(api.stayRefunds.decidedPage, status === "requested" ? "skip" : { status }, { initialNumItems: 20 });
  const rows = status === "requested" ? waiting : decided.status === "LoadingFirstPage" ? undefined : decided.results;
  const [answer, setAnswer] = useState<{ r: Row; approve: boolean } | null>(null);
  return (
    <>
      <Choices value={String(status)} className="flex flex-wrap items-center gap-2 px-5 pt-5 sm:px-8">
        {(["requested", "approved", "rejected"] as const).map((s) => (
          <Choice key={s} value={String(s)} onClick={() => setStatus(s)}>
            {{ requested: "Waiting for a decision", approved: "Approved", rejected: "Rejected" }[s]}
          </Choice>
        ))}
      </Choices>
      <p className="px-5 pt-3 text-sm text-muted sm:px-8">Call the guest and the place before deciding. Approving sends the whole payment back to how the guest paid and cancels the stay.</p>
      <AdminTable label="Stay refund requests" className="min-w-[60rem]">
        <TableHeader className={adminTableHeader}>
          <TableRow>
            <TableHead scope="col" className="px-5 py-4 sm:px-8">Guest</TableHead>
            <TableHead scope="col" className="px-4 py-4">Stay</TableHead>
            <TableHead scope="col" className="px-4 py-4 text-right">Paid</TableHead>
            <TableHead scope="col" className="px-4 py-4">Reason</TableHead>
            <TableHead scope="col" className="px-5 py-4 text-right sm:px-8">{status === "requested" ? "Decision" : "Note"}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={adminTableRows}>
          {(rows ?? []).map((r) => (
            <TableRow key={r._id} className="align-top hover:bg-slate-50">
              <TableCell className="px-5 py-4 sm:px-8">
                <p className="font-semibold text-ink">{r.guest.name}</p>
                <p className="text-xs text-muted">{[r.guest.phone, r.guest.email].filter(Boolean).join(" · ") || "No contact details"}</p>
                <p className="mt-1 text-xs text-muted">Asked {manilaDateTime(r._creationTime)}</p>
              </TableCell>
              <TableCell className="px-4 py-4">
                <p className="font-semibold text-ink">{r.place.name}</p>
                {r.stay ? <p className="text-xs text-muted">{dayRange(r.stay.checkIn, r.stay.checkOut)}{r.stay.guests ? ` · ${countOf(r.stay.guests, "guest")}` : ""}</p> : null}
                {r.place.phone ? <a href={`tel:${r.place.phone.replace(/\s/g, "")}`} className="text-xs font-semibold text-primary hover:underline">Call the place</a> : <p className="text-xs text-muted">No phone for the place</p>}
              </TableCell>
              <TableCell className="px-4 py-4 text-right tabular-nums">
                {r.payment ? (
                  <>
                    <p className="font-bold text-ink">{pesoExact(r.payment.charged + r.payment.creditApplied)}</p>
                    <p className="text-xs text-muted">deposit {pesoExact(r.payment.deposit)} + fee {pesoExact(r.payment.fee)}</p>
                    <p className="text-xs text-muted">{METHOD[r.payment.method]}{r.payment.creditApplied ? ` + ${pesoExact(r.payment.creditApplied)} credit` : ""}</p>
                  </>
                ) : "—"}
              </TableCell>
              <TableCell className="max-w-xs break-words px-4 py-4 text-sm">{r.reason}</TableCell>
              <TableCell className="px-5 py-4 text-right sm:px-8">
                {status === "requested" ? (
                  <span className="inline-flex flex-wrap justify-end gap-2">
                    <Button type="button" onClick={() => setAnswer({ r, approve: true })}>Approve refund</Button>
                    <Button type="button" variant="outline" onClick={() => setAnswer({ r, approve: false })}>Reject</Button>
                  </span>
                ) : (
                  <span className="block max-w-xs text-left text-sm">
                    <Pill tone={status === "approved" ? "success" : "neutral"}>{status === "approved" ? (r.amount !== null ? `Refunded ${pesoExact(r.amount)}` : "Refunded") : "Rejected"}</Pill>
                    <span className="mt-1 block text-muted">{r.note}</span>
                  </span>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!rows?.length ? (
            <TableRow><TableCell colSpan={5} className="px-5 py-8 text-sm text-muted sm:px-8">{rows === undefined ? "Loading requests…" : status === "requested" ? "No refund requests waiting." : "Nothing here yet."}</TableCell></TableRow>
          ) : null}
        </TableBody>
      </AdminTable>
      {status !== "requested" ? <AdminLoadMore status={decided.status} loadMore={decided.loadMore} label="decided requests" /> : null}
      {answer ? <DecideDialog r={answer.r} approve={answer.approve} onClose={() => setAnswer(null)} /> : null}
    </>
  );
}

function DecideDialog({ r, approve, onClose }: { r: Row; approve: boolean; onClose: () => void }) {
  const approveRefund = useKeyedMutation(api.stayRefunds.approve);
  const reject = useMutation(api.stayRefunds.reject);
  const { error, pending, run } = useAction();
  const [note, setNote] = useState("");
  const [part, setPart] = useState(false);
  const [amountText, setAmountText] = useState("");
  const total = r.payment ? r.payment.charged + r.payment.creditApplied : 0;
  const deposit = r.payment?.deposit ?? 0;
  const amount = part ? fareCentavos(amountText) : null;
  // Part of the deposit: more than nothing, less than all of it (all of it is a full refund).
  const amountOk = !part || (amount !== null && amount > 0 && amount < deposit);
  const submit = async () => {
    const ok = await run(() => (approve
      ? approveRefund({ requestId: r._id, note, ...(part && amount !== null ? { amount } : {}) })
      : reject({ requestId: r._id, note })));
    if (ok) onClose();
  };
  return (
    <AdminDialog title={approve ? `Refund ${r.guest.name}` : "Reject the refund request"} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        {approve ? (
          <RadioGroup value={part ? "part" : "full"} onValueChange={(next) => setPart(next === "part")} aria-label="How much goes back" className="gap-2">
            <label className="flex items-start gap-3 text-sm text-ink">
              <RadioGroupItem value="full" className="mt-0.5" />
              <span><span className="font-semibold">Full refund: {pesoExact(total)}</span><span className="block text-muted">Deposit and Kadao&apos;s fee back to the guest&apos;s {r.payment ? METHOD[r.payment.method] : "payment method"}{r.payment?.creditApplied ? " (credit used comes back as credit)" : ""}.</span></span>
            </label>
            <label className="flex items-start gap-3 text-sm text-ink">
              <RadioGroupItem value="part" className="mt-0.5" />
              <span><span className="font-semibold">Part of the deposit</span><span className="block text-muted">When the place&apos;s policy keeps some of it. The rest of the {pesoExact(deposit)} deposit goes to the place; Kadao keeps its fee.</span></span>
            </label>
            {part ? (
              <label className="ml-7 block text-sm font-semibold">Amount back to the guest (₱)
                <Input className="mt-1 max-w-40" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder={String(Math.round(deposit / 200))} />
                {!amountOk && amountText ? <span className="mt-1 block text-xs font-normal text-danger">Enter more than ₱0 and less than {pesoExact(deposit)}.</span> : null}
              </label>
            ) : null}
            <p className="text-sm text-muted">Either way the stay at {r.place.name} is cancelled, the room is free again and both sides are told.</p>
          </RadioGroup>
        ) : <p className="text-sm text-muted">The deposit stays with {r.place.name} and the stay goes ahead. The guest sees your reason.</p>}
        {error ? <Alert>{error}</Alert> : null}
        <label className="block text-sm font-semibold">
          {approve ? "Note for the guest and the place" : "Reason shown to the guest"}
          <Textarea className="mt-1 h-24 py-2" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoFocus
            placeholder={approve ? "e.g. The place agreed to a full refund." : "e.g. The place's policy keeps the deposit for cancellations the day before."} />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Back</Button>
          <Button type="button" variant={approve ? "default" : "destructive"} disabled={pending || note.trim().length < 3 || !amountOk || (part && !amountText)} onClick={() => void submit()}>
            {pending ? "Saving…" : approve ? (part && amount ? `Refund ${pesoExact(amount)}` : "Approve refund") : "Reject"}
          </Button>
        </div>
      </div>
    </AdminDialog>
  );
}
