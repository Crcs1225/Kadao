"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { useAction } from "@/features/admin/use-action";
import { manilaDateTime, pesoExact } from "@/lib/format";
import { parsePesos } from "@/lib/money-input";

import { LoadOlder } from "@/features/tourist/tourist-ui";

import { CLAIM_STATUS, PhotoPicker, PhotoStrip, usePhotoUpload } from "./claim-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type Claim = FunctionReturnType<typeof api.restaurantClaims.inbox>[number];

/**
 * P2-14: customers' refund claims on served orders. Refund (back to the customer's method, taken
 * from your next payout), say you refunded in person, or decline with a reason. Declined or
 * unanswered claims can go to Kadao, whose decision is final.
 */
export function RestaurantClaims() {
  const claims = useQuery(api.restaurantClaims.inbox, {});
  const decided = usePaginatedQuery(api.restaurantClaims.decidedPage, {}, { initialNumItems: 5 });
  if (!claims || (claims.length === 0 && decided.results.length === 0)) return null;
  const open = claims.filter((c) => c.status === "open").length;
  return (
    <Section title="Refund claims" count={open}>
      <p className="mb-3 text-sm text-muted">Answer before the time shown. A refund goes back to the customer&apos;s payment method and is taken from your next payout. If you decline or do not answer, the customer can ask Kadao to decide.</p>
      <ul className="space-y-3">{claims.map((c) => <ClaimCard key={c._id} c={c} />)}</ul>
      {decided.results.length ? (
        <Collapsible className="mt-4">
          <CollapsibleTrigger className="block w-full text-left cursor-pointer text-sm font-semibold">Decided claims</CollapsibleTrigger>
          <CollapsibleContent><ul className="mt-3 space-y-3">{decided.results.map((c) => <ClaimCard key={c._id} c={c} />)}</ul>
          <LoadOlder status={decided.status} onLoad={() => decided.loadMore(10)} label="Show older claims" /></CollapsibleContent>
        </Collapsible>
      ) : null}
    </Section>
  );
}

function ClaimCard({ c }: { c: Claim }) {
  const answer = useMutation(api.restaurantClaims.answer);
  const upload = usePhotoUpload();
  const { error, pending, run } = useAction();
  const [mode, setMode] = useState<"refund" | "in_person" | "decline" | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState(String(c.amount / 100));
  const [photos, setPhotos] = useState<File[]>([]);
  const status = CLAIM_STATUS[c.status]!;
  const centavos = parsePesos(amount);

  const send = () => void run(async () => {
    const ids: Id<"_storage">[] = [];
    for (const p of photos) ids.push(await upload(p));
    await answer({ claimId: c._id, kind: mode!, note, photos: ids, ...(mode === "refund" ? { amount: centavos ?? c.amount } : {}) });
    setMode(null);
  });

  return (
    <li className="space-y-3 rounded-card border border-line bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">Order {c.order?.code}</span>
        <Pill tone={status.tone}>{status.label}</Pill>
        <span className="text-sm text-muted">{c.customerFirstName} · {c.reasonLabel} · {pesoExact(c.amount)} of {pesoExact(c.order?.itemsTotal ?? 0)}</span>
      </div>
      <p className="text-sm">{c.details}</p>
      <PhotoStrip urls={c.photos} label="Customer's photo" />
      {c.status === "open" ? <p className="text-xs text-muted">Answer by {manilaDateTime(c.answerBy)}.</p> : null}
      {c.answer ? <p className="text-sm text-muted">Your answer: {c.answer.kind === "refund" ? `refunded ${pesoExact(c.answer.amount ?? c.amount)}` : c.answer.kind === "in_person" ? "refunded in person" : "declined"}{c.answer.note ? `. ${c.answer.note}` : ""}</p> : null}
      {c.status === "escalated" ? <p className="text-sm text-muted">The customer asked Kadao to decide: {c.escalationNote}</p> : null}
      {c.decision ? <p className="text-sm">Kadao&apos;s decision: {c.decision.outcome === "refund" ? `refund ${pesoExact(c.decision.amount ?? c.amount)}, taken from your next payout` : "no refund"}. {c.decision.note}</p> : null}
      {error ? <Alert>{error}</Alert> : null}
      {c.status === "open" && mode === null ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setMode("refund")}>Refund</Button>
          <Button type="button" variant="outline" onClick={() => setMode("in_person")}>I refunded in person</Button>
          <Button type="button" variant="outline" onClick={() => setMode("decline")}>Decline</Button>
        </div>
      ) : null}
      {c.status === "open" && mode !== null ? (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          {mode === "refund" ? (
            <label className="grid gap-1 text-sm font-semibold">
              Amount to refund (₱)
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <span className="text-xs font-normal text-muted">Up to {pesoExact(c.amount)}. It goes back to the customer&apos;s {c.paidWith ?? "payment method"}.</span>
            </label>
          ) : null}
          <label className="grid gap-1 text-sm font-semibold">
            {mode === "decline" ? "Why are you declining?" : "Note for the customer (optional)"}
            <Textarea className="h-20 py-2" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="grid gap-1 text-sm font-semibold">
            Your photos (optional, up to 4)
            <PhotoPicker id={`answer-${c._id}`} files={photos} onChange={setPhotos} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={mode === "decline" ? "destructive" : "default"} disabled={pending || (mode === "decline" && note.trim().length < 3) || (mode === "refund" && (centavos === null || centavos < 1 || centavos > c.amount))} onClick={send}>
              {pending ? "Sending…" : mode === "refund" ? "Refund the customer" : mode === "in_person" ? "Send" : "Decline the claim"}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setMode(null)}>Back</Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
