"use client";

import { countOf, dayRange, MISSED_SCAN_WARNING } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo, useState } from "react";

import { Alert, Pill } from "@/components/ui/console-ui";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { fareCentavos } from "./money-input";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { ADMIN_PADDING } from "./admin-table";
import { AdminLoadMore } from "./admin-pagination";
import { UnscannedTours } from "./unscanned-tours";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Choice, Choices } from "@/components/ui/choices";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";

type Status = "requested" | "approved" | "rejected" | "unscanned";
type Row = FunctionReturnType<typeof api.stayRefunds.queue>[number];
const col = dataColumns<Row>();
const METHOD = { gcash: "GCash", maya: "Maya", card: "Card" } as const;

/**
 * Q22: guests asking for a paid stay deposit back. Call the guest and the place, then approve (the
 * whole charge goes back, the stay is cancelled) or reject with a reason the guest sees.
 */
export function StayRefunds({ initial = "requested" }: { initial?: Status }) {
  const [status, setStatus] = useState<Status>(initial);
  const waiting = useQuery(api.stayRefunds.queue, status === "requested" ? { status } : "skip");
  const decided = usePaginatedQuery(api.stayRefunds.decidedPage, status === "approved" || status === "rejected" ? { status } : "skip", { initialNumItems: 20 });
  const rows = status === "requested" ? waiting : decided.status === "LoadingFirstPage" ? undefined : decided.results;
  const [answer, setAnswer] = useState<{ r: Row; approve: boolean } | null>(null);
  const columns = useMemo(() => col.columns([
    col.accessor((r) => r.guest.name, {
      id: "guest", header: "Guest",
      cell: ({ row: { original: r } }) => (
        <>
          <p className="font-semibold text-ink">{r.guest.name}</p>
          <p className="text-xs text-muted">{[r.guest.phone, r.guest.email].filter(Boolean).join(" · ") || "No contact details"}</p>
          <p className="mt-1 text-xs text-muted">Asked {manilaDateTime(r._creationTime)}</p>
        </>
      ),
    }),
    col.accessor((r) => r.stay?.checkIn ?? "", {
      id: "stay", header: "Stay",
      cell: ({ row: { original: r } }) => (
        <>
          <p className="font-semibold text-ink">{r.place.name}</p>
          {r.stay ? <p className="text-xs text-muted">{dayRange(r.stay.checkIn, r.stay.checkOut)}{r.stay.guests ? ` · ${countOf(r.stay.guests, "guest")}` : ""}</p> : null}
          {r.stay?.checkedInAt ? <p className="mt-1"><Pill tone="warning">Checked in {manilaDateTime(r.stay.checkedInAt)}</Pill></p> : null}
          {r.place.phone ? <a href={`tel:${r.place.phone.replace(/\s/g, "")}`} className="text-xs font-semibold text-primary hover:underline">Call the place</a> : <p className="text-xs text-muted">No phone for the place</p>}
        </>
      ),
    }),
    col.accessor((r) => r.payment ? r.payment.charged + r.payment.creditApplied : undefined, {
      id: "paid", header: "Paid", sortUndefined: "last", meta: { align: "right", className: "tabular-nums" },
      cell: ({ row: { original: r } }) => r.payment ? (
        <>
          <p className="font-bold text-ink">{pesoExact(r.payment.charged + r.payment.creditApplied)}</p>
          <p className="text-xs text-muted">deposit {pesoExact(r.payment.deposit)} + fee {pesoExact(r.payment.fee)}</p>
          <p className="text-xs text-muted">{METHOD[r.payment.method]}{r.payment.creditApplied ? ` + ${pesoExact(r.payment.creditApplied)} credit` : ""}</p>
        </>
      ) : "—",
    }),
    col.accessor("reason", { header: "Reason", enableSorting: false, meta: { className: "max-w-xs whitespace-normal break-words text-sm" } }),
    col.display({
      id: "decision", header: status === "requested" ? "Decision" : "Note", meta: { align: "right" },
      cell: ({ row: { original: r } }) => status === "requested" ? (
        <span className="inline-flex flex-wrap justify-end gap-2">
          <Button type="button" onClick={() => setAnswer({ r, approve: true })}>Approve refund</Button>
          <Button type="button" variant="outline" onClick={() => setAnswer({ r, approve: false })}>Reject</Button>
        </span>
      ) : (
        <span className="block max-w-xs whitespace-normal text-left text-sm">
          <Pill tone={status === "approved" ? "success" : "neutral"}>{status === "approved" ? (r.amount !== null ? `Refunded ${pesoExact(r.amount)}` : "Refunded") : "Rejected"}</Pill>
          <span className="mt-1 block text-muted">{r.note}</span>
        </span>
      ),
    }),
  ]), [status]);
  return (
    <>
      <Choices value={String(status)} className="flex flex-wrap items-center gap-2 px-5 pt-5 sm:px-8">
        {(["requested", "approved", "rejected", "unscanned"] as const).map((s) => (
          <Choice key={s} value={String(s)} onClick={() => setStatus(s)}>
            {{ requested: "Waiting for a decision", approved: "Approved", rejected: "Rejected", unscanned: "Never scanned in" }[s]}
          </Choice>
        ))}
      </Choices>
      {status === "unscanned" ? <><UnscannedStays /><UnscannedTours /></> : <>
      <p className="px-5 pt-3 text-sm text-muted sm:px-8">Call the guest and the place before deciding. Approving sends the whole payment back to how the guest paid and cancels the stay.</p>
      <DataTable label="Stay refund requests" data={rows} columns={columns} getRowId={(r) => r._id}
        complete={status === "requested" || decided.status === "Exhausted"} className={cn("min-w-[60rem]", ADMIN_PADDING)}
        rowClassName={() => "align-top"} loadingText="Loading requests…"
        empty={status === "requested" ? "No refund requests waiting." : "Nothing here yet."} />
      {status !== "requested" ? <AdminLoadMore status={decided.status} loadMore={decided.loadMore} label="decided requests" /> : null}
      {answer ? <DecideDialog r={answer.r} approve={answer.approve} onClose={() => setAnswer(null)} /> : null}
      </>}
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
        {approve && r.stay?.checkedInAt ? <Alert>{r.place.name} scanned this guest in on {manilaDateTime(r.stay.checkedInAt)}, so the stay happened. Refund only if the guest shows a real problem (photos, messages).</Alert> : null}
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

type Unscanned = FunctionReturnType<typeof api.checkIns.unscannedQueue>[number];
const ucol = dataColumns<Unscanned>();

/**
 * Kadao guests' stays that ended but were never scanned in (decided 2026-12-20): the place forgot, or the guest never
 * came. Ask the guest; if they stayed (or do not answer within about 3 days), complete it so the place is paid. If
 * they never came, they ask for the deposit back from their stay page.
 */
function UnscannedStays() {
  const [today] = useState(() => manilaToday());
  const rows = useQuery(api.checkIns.unscannedQueue, { today });
  const [completing, setCompleting] = useState<Unscanned | null>(null);
  const columns = useMemo(() => ucol.columns([
    ucol.accessor((r) => r.guest.name, {
      id: "guest", header: "Guest",
      cell: ({ row: { original: r } }) => (
        <>
          <p className="font-semibold text-ink">{r.guest.name}</p>
          {r.guest.phone ? <a href={`tel:${r.guest.phone.replace(/\s/g, "")}`} className="text-xs font-semibold text-primary hover:underline">Call the guest</a> : <p className="text-xs text-muted">No phone</p>}
        </>
      ),
    }),
    ucol.accessor((r) => r.checkOut, {
      id: "stay", header: "Stay",
      cell: ({ row: { original: r } }) => (
        <>
          <p className="font-semibold text-ink">{r.place.name}</p>
          <p className="text-xs text-muted">{dayRange(r.checkIn, r.checkOut)}{r.guests ? ` · ${countOf(r.guests, "guest")}` : ""}</p>
          {r.place.missedScans > 0 ? <p className="mt-1"><Pill tone="warning">{countOf(r.place.missedScans, "missed scan")} before</Pill></p> : null}
        </>
      ),
    }),
    ucol.accessor((r) => r.deposit ?? undefined, {
      id: "deposit", header: "Held deposit", sortUndefined: "last", meta: { align: "right", className: "tabular-nums" },
      cell: ({ row: { original: r } }) => r.deposit !== null ? pesoExact(r.deposit) : "—",
    }),
    ucol.display({
      id: "action", header: "Decision", meta: { align: "right" },
      cell: ({ row: { original: r } }) => <Button type="button" onClick={() => setCompleting(r)}>Guest stayed: complete</Button>,
    }),
  ]), []);
  return (
    <>
      <p className="px-5 pt-3 text-sm text-muted sm:px-8">These stays ended but the place never scanned the guest in, so the place is not paid. Ask the guest if they stayed. If yes, or no answer after about 3 days, complete it. If they never came, tell them to ask for the deposit back from their stay page.</p>
      <DataTable label="Stays never scanned in" data={rows} columns={columns} getRowId={(r) => r._id} complete
        className={cn("min-w-[48rem]", ADMIN_PADDING)} rowClassName={() => "align-top"} loadingText="Loading stays…" empty="Every stay that ended was scanned in." />
      {completing ? <CompleteDialog r={completing} onClose={() => setCompleting(null)} /> : null}
    </>
  );
}

function CompleteDialog({ r, onClose }: { r: Unscanned; onClose: () => void }) {
  const complete = useMutation(api.checkIns.completeUnscannedStay);
  const { error, pending, run } = useAction();
  const [note, setNote] = useState("");
  const submit = async () => {
    if (await run(() => complete({ resortBookingId: r._id, note }))) onClose();
  };
  return (
    <AdminDialog title={`Complete the stay at ${r.place.name}`} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">The held deposit{r.deposit !== null ? ` of ${pesoExact(r.deposit)}` : ""} goes to the place, which is reminded to scan every guest (and warned after {MISSED_SCAN_WARNING} missed scans). The guest can then review the stay.</p>
        {error ? <Alert>{error}</Alert> : null}
        <label className="block text-sm font-semibold">How you checked
          <Textarea className="mt-1 h-24 py-2" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoFocus placeholder="e.g. Guest confirmed by phone they stayed both nights." />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Back</Button>
          <Button type="button" disabled={pending || note.trim().length < 3} onClick={() => void submit()}>{pending ? "Saving…" : "Complete stay"}</Button>
        </div>
      </div>
    </AdminDialog>
  );
}
