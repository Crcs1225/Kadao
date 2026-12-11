"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { CLAIM_REASON_LABEL, CLAIM_REASONS, type ClaimReason } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { CLAIM_STATUS, PhotoPicker, PhotoStrip, usePhotoUpload } from "@/features/restaurants/claim-parts";
import { errorText } from "@/lib/errors";
import { manilaDateTime, pesoExact } from "@/lib/format";
import { parsePesos } from "@/lib/money-input";
import { useNow } from "@/lib/use-now";

import { card, ErrorNote } from "./tourist-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

/**
 * P2-14: after a served order, the customer can ask for money back once, with photos. Shows the
 * restaurant's answer and lets the customer confirm an in-person refund or take it to Kadao.
 */
export function OrderClaim({ orderId }: { orderId: Id<"restaurantOrders"> }) {
  const data = useQuery(api.restaurantClaims.forOrder, { orderId });
  const now = useNow(60_000);
  if (!data) return null;
  if (data.claim) return <ClaimStatus claim={data.claim} now={now} />;
  if (data.fileUntil === null || now > data.fileUntil) return null;
  return <ClaimForm orderId={orderId} itemsTotal={data.itemsTotal} fileUntil={data.fileUntil} />;
}

function ClaimForm({ orderId, itemsTotal, fileUntil }: { orderId: Id<"restaurantOrders">; itemsTotal: number; fileUntil: number }) {
  const file = useMutation(api.restaurantClaims.file);
  const upload = usePhotoUpload();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ClaimReason>("missing_item");
  const [amount, setAmount] = useState("");
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const centavos = parsePesos(amount);
  const valid = centavos !== null && centavos >= 1 && centavos <= itemsTotal && details.trim().length >= 5;

  if (!open) {
    return (
      <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-sm text-muted">Something wrong with the order? You can ask for money back until {manilaDateTime(fileUntil)}.</p>
        <Button type="button" variant="outline" size="lg" onClick={() => setOpen(true)}>Ask for a refund</Button>
      </section>
    );
  }
  return (
    <section className={`${card} space-y-4`} aria-labelledby="claim-h">
      <h2 id="claim-h" className="text-lg font-bold text-ink">Ask for a refund</h2>
      <p className="text-sm text-muted">The restaurant answers first. If it declines or does not answer, you can ask Kadao to decide. Add photos, for example of the receipt or the dish.</p>
      <div role="radiogroup" aria-label="What went wrong" className="flex flex-wrap gap-2">
        {CLAIM_REASONS.map((r) => (
          <Button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)} variant={reason === r ? "default" : "outline"} size="lg">{CLAIM_REASON_LABEL[r]}</Button>
        ))}
      </div>
      <label className="grid gap-1 text-sm font-semibold">
        Amount to get back (₱)
        <Input className="min-h-11 rounded-2xl px-4" inputMode="decimal" placeholder={`Up to ${pesoExact(itemsTotal)}`} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <span className="text-xs font-normal text-muted">At most the dishes total, {pesoExact(itemsTotal)}.</span>
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        What happened?
        <Textarea className={`min-h-11 rounded-2xl px-4 min-h-24`} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. The halo-halo never came to the table." />
      </label>
      <div className="grid gap-1 text-sm font-semibold">
        Photos (up to 4)
        <PhotoPicker id="claim-photos" files={photos} onChange={setPhotos} />
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="lg" disabled={busy || !valid} onClick={() => {
          setBusy(true);
          setError(null);
          (async () => {
            const ids = [];
            for (const p of photos) ids.push(await upload(p));
            await file({ orderId, reason, amount: centavos!, details, photos: ids });
          })().catch((e: unknown) => setError(errorText(e))).finally(() => setBusy(false));
        }}>{busy ? "Sending…" : "Send to the restaurant"}</Button>
        <Button type="button" variant="outline" size="lg" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </section>
  );
}

type Claim = NonNullable<NonNullable<ReturnType<typeof useQuery<typeof api.restaurantClaims.forOrder>>>["claim"]>;

function ClaimStatus({ claim: c, now }: { claim: Claim; now: number }) {
  const confirm = useMutation(api.restaurantClaims.confirmInPerson);
  const escalate = useMutation(api.restaurantClaims.escalate);
  const [note, setNote] = useState("");
  const [escalating, setEscalating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = CLAIM_STATUS[c.status]!;
  const inTime = c.escalateUntil === null || now <= c.escalateUntil;
  const canEscalate = inTime && (c.status === "declined" || c.status === "in_person" || (c.status === "open" && now >= c.answerBy));
  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn().catch((e: unknown) => setError(errorText(e))).finally(() => setBusy(false));
  };

  return (
    <section className={`${card} space-y-3`} aria-labelledby="claim-h">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="claim-h" className="text-lg font-bold text-ink">Your refund claim</h2>
        <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{status.label}</span>
      </div>
      <p className="text-sm">{c.reasonLabel} · {pesoExact(c.amount)} · {c.details}</p>
      <PhotoStrip urls={c.photos} label="Your photo" />
      {c.status === "open" ? <p className="text-sm text-muted">{now < c.answerBy ? `The restaurant answers by ${manilaDateTime(c.answerBy)}.` : "The restaurant did not answer in time. You can ask Kadao to decide."}</p> : null}
      {c.answer ? (
        <div className="space-y-2 rounded-2xl bg-cream p-3 text-sm">
          <p className="font-semibold">{c.restaurant.name}: {c.answer.kind === "refund" ? `refunded ${pesoExact(c.answer.amount ?? c.amount)}` : c.answer.kind === "in_person" ? "says it refunded you in person" : "declined"}</p>
          {c.answer.note ? <p>{c.answer.note}</p> : null}
          <PhotoStrip urls={c.answer.photos} label="Restaurant's photo" />
        </div>
      ) : null}
      {c.refunded ? <p className="text-sm font-semibold text-success">{pesoExact(c.refunded.amount)} goes back to your {c.paidWith ?? "payment method"}{c.refunded.by === "kadao" ? " (decided by Kadao)" : ""}.</p> : null}
      {c.decision ? <p className="text-sm">Kadao&apos;s decision: {c.decision.note}</p> : null}
      {c.status === "in_person" && c.confirmBy ? <p className="text-sm text-muted">If you do nothing, this closes on {manilaDateTime(c.confirmBy)}.</p> : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {c.status === "in_person" ? <Button type="button" size="lg" disabled={busy} onClick={() => act(() => confirm({ claimId: c._id }))}>Yes, I got the money back</Button> : null}
      {canEscalate ? (escalating ? (
        <div className="space-y-2">
          <label className="grid gap-1 text-sm font-semibold">
            Tell Kadao what happened
            <Textarea className={`min-h-11 rounded-2xl px-4 min-h-20`} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="lg" disabled={busy || note.trim().length < 5} onClick={() => act(() => escalate({ claimId: c._id, note }))}>Ask Kadao to decide</Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setEscalating(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" size="lg" onClick={() => setEscalating(true)}>{c.status === "in_person" ? "I did not get it back" : "Ask Kadao to decide"}</Button>
      )) : null}
    </section>
  );
}
