"use client";

import { clockLabel, dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { CLAIM_STATUS, PhotoStrip } from "@/features/restaurants/claim-parts";
import { manilaDateTime, pesoExact } from "@/lib/format";
import { parsePesos } from "@/lib/money-input";

import { AdminLoadMore } from "./admin-pagination";
import { useAction } from "./use-action";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type Claim = FunctionReturnType<typeof api.restaurantClaims.disputes>["open"][number];

/**
 * P2-14: restaurant refund claims the customer took to Kadao. Both sides' photos side by side; the
 * admin refunds (Kadao refunds first, taken from the restaurant's next payout) or closes. Final.
 */
export function ClaimDisputes() {
  const data = useQuery(api.restaurantClaims.disputes, {});
  const decided = usePaginatedQuery(api.restaurantClaims.decidedDisputesPage, {}, { initialNumItems: 10 });
  if (!data) return null;
  return (
    <Section variant="admin" title="Restaurant refund claims" count={data.open.length}>
      {data.open.length === 0 ? <p className="text-sm text-muted">No claims waiting for a decision.</p> : (
        <ul className="space-y-4">{data.open.map((c) => <OpenClaim key={c._id} c={c} />)}</ul>
      )}
      {decided.results.length ? (
        <Collapsible className="mt-5">
          <CollapsibleTrigger className="block w-full text-left cursor-pointer text-sm font-semibold">Decided claims</CollapsibleTrigger>
          <CollapsibleContent><ul className="mt-3 space-y-2 text-sm">
            {decided.results.map((c) => (
              <li key={c._id} className="rounded-xl border border-line p-3">
                <span className="font-semibold">Order {c.order?.code} · {c.restaurant.name}</span> · {c.decision?.outcome === "refund" ? `refunded ${pesoExact(c.decision.amount ?? c.amount)}` : "closed, no refund"} · {c.decision?.note}
              </li>
            ))}
          </ul>
          <AdminLoadMore status={decided.status} loadMore={decided.loadMore} label="decided claims" /></CollapsibleContent>
        </Collapsible>
      ) : null}
    </Section>
  );
}

function OpenClaim({ c }: { c: Claim }) {
  const decide = useMutation(api.restaurantClaims.decide);
  const { error, pending, run } = useAction();
  const [amount, setAmount] = useState(String(c.amount / 100));
  const [note, setNote] = useState("");
  const centavos = parsePesos(amount);
  const status = CLAIM_STATUS[c.status]!;

  return (
    <li className="space-y-3 rounded-card border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">Order {c.order?.code} · {c.restaurant.name}</span>
        <Pill tone={status.tone}>{status.label}</Pill>
        <span className="text-sm text-muted">Escalated {c.escalatedAt ? manilaDateTime(c.escalatedAt) : ""}</span>
      </div>
      <p className="text-sm text-muted">
        Customer: {c.customer.name}{c.customer.phone ? ` · ${c.customer.phone}` : ""} · Restaurant: {c.restaurant.phone ?? "no phone on file"} · Paid with {c.paidWith ?? "—"}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="min-w-0 space-y-2 rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-bold uppercase tracking-widest text-muted">Customer</p>
          <p className="text-sm font-semibold">{c.reasonLabel} · asks {pesoExact(c.amount)} of {pesoExact(c.order?.itemsTotal ?? 0)}</p>
          <p className="text-sm">{c.details}</p>
          <PhotoStrip urls={c.photos} label="Customer's photo" />
          {c.escalationNote ? <p className="text-sm">To Kadao: {c.escalationNote}</p> : null}
        </div>
        <div className="min-w-0 space-y-2 rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-bold uppercase tracking-widest text-muted">Restaurant</p>
          {c.answer ? (
            <>
              <p className="text-sm font-semibold">{c.answer.kind === "decline" ? "Declined" : c.answer.kind === "in_person" ? "Says it refunded in person" : "Refunded"}</p>
              {c.answer.note ? <p className="text-sm">{c.answer.note}</p> : null}
              <PhotoStrip urls={c.answer.photos} label="Restaurant's photo" />
            </>
          ) : <p className="text-sm">Did not answer by {manilaDateTime(c.answerBy)}.</p>}
        </div>
      </div>
      {c.order ? <p className="text-xs text-muted">Order: {c.order.items.map((i) => `${i.qty} × ${i.name}`).join(", ")} · {dayText(c.order.date)} {clockLabel(c.order.time)}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">
          Refund amount (₱)
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <span className="text-xs font-normal text-muted">Up to {pesoExact(c.amount)}. Kadao refunds now and takes it from the restaurant&apos;s next payout.</span>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Decision note (both sides see it)
          <Input maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending || note.trim().length < 3 || centavos === null || centavos < 1 || centavos > c.amount}
          onClick={() => void run(() => decide({ claimId: c._id, outcome: "refund", amount: centavos!, note }))}>Refund {centavos ? pesoExact(centavos) : ""}</Button>
        <Button type="button" variant="outline" disabled={pending || note.trim().length < 3}
          onClick={() => void run(() => decide({ claimId: c._id, outcome: "close", note }))}>Close without refund</Button>
      </div>
      <p className="text-xs text-muted">The decision is final and recorded in the Activity Log.</p>
    </li>
  );
}
