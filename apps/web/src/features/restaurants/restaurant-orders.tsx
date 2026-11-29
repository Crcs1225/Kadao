"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { useAction } from "@/features/admin/use-action";
import { manilaDateTime, pesoExact } from "@/lib/format";

type Order = FunctionReturnType<typeof api.restaurantOrders.inbox>[number];

const GROUPS = [
  { id: "new", label: "New", statuses: ["requested"] },
  { id: "active", label: "Confirmed and cooking", statuses: ["confirmed", "preparing"] },
  { id: "done", label: "Done", statuses: ["served", "no_show", "declined", "expired", "cancelled"] },
] as const;

const TONE: Record<string, "primary" | "success" | "warning" | "danger" | "neutral"> = {
  requested: "warning", confirmed: "primary", preparing: "primary", served: "success", no_show: "danger", declined: "neutral", expired: "neutral", cancelled: "neutral",
};
const LABEL: Record<string, string> = {
  requested: "Waiting for you", confirmed: "Confirmed", preparing: "Preparing", served: "Served", no_show: "No-show", declined: "Declined", expired: "Expired (not answered)", cancelled: "Cancelled by customer",
};

/** P2-13: the restaurant's pre-orders. Customers appear by first name only. */
export function RestaurantOrders() {
  const orders = useQuery(api.restaurantOrders.inbox, {});
  const [group, setGroup] = useState<(typeof GROUPS)[number]["id"]>("new");
  const shown = (orders ?? []).filter((o) => (GROUPS.find((g) => g.id === group)!.statuses as readonly string[]).includes(o.status));
  const count = (id: string) => (orders ?? []).filter((o) => (GROUPS.find((g) => g.id === id)!.statuses as readonly string[]).includes(o.status)).length;
  return (
    <Section title="Pre-orders">
      <p className="mb-3 text-sm text-muted">Customers pay the whole order online; the money is held for you and released when you mark the order served (or no-show after you started preparing). Declining or not answering in time refunds the customer in full.</p>
      <div role="group" aria-label="Order status" className="mb-4 flex flex-wrap gap-2">
        {GROUPS.map((g) => (
          <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={group === g.id ? btn.primary : btn.outline}>{g.label} ({count(g.id)})</button>
        ))}
      </div>
      {orders === undefined ? <p className="text-sm text-muted">Loading…</p> : shown.length === 0 ? <p className="text-sm text-muted">No orders here.</p> : (
        <ul className="space-y-3">{shown.map((o) => <OrderCard key={o._id} o={o} />)}</ul>
      )}
    </Section>
  );
}

function OrderCard({ o }: { o: Order }) {
  const respond = useMutation(api.restaurantOrders.respond);
  const preparing = useMutation(api.restaurantOrders.markPreparing);
  const complete = useMutation(api.restaurantOrders.complete);
  const { error, pending, run } = useAction();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <li className="rounded-card border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold text-ink">{o.guestFirstName} · {o.pax} pax · {o.date} at {o.time}</p>
          <p className="text-xs text-muted">Order {o.code}{o.respondBy && o.status === "requested" ? ` · answer by ${manilaDateTime(o.respondBy)}` : ""}</p>
        </div>
        <Pill tone={TONE[o.status] ?? "neutral"}>{LABEL[o.status] ?? o.status}</Pill>
      </div>
      <ul className="mt-3 space-y-0.5 text-sm">
        {o.items.map((i) => <li key={i.name} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span className="tabular-nums">{pesoExact(i.price * i.qty)}</span></li>)}
        <li className="flex justify-between gap-3 border-t border-line pt-1 font-bold"><span>For you</span><span className="tabular-nums">{pesoExact(o.quote.itemsTotal)}</span></li>
      </ul>
      {o.note ? <p className="mt-2 rounded-input bg-cream p-2 text-sm">Note: {o.note}</p> : null}
      {o.declineReason ? <p className="mt-2 text-sm text-muted">Your reason: {o.declineReason}</p> : null}
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {o.status === "requested" && !declining ? (
          <>
            <button type="button" className={btn.primary} disabled={pending} onClick={() => void run(() => respond({ orderId: o._id, accept: true }))}>Accept</button>
            <button type="button" className={btn.outline} disabled={pending} onClick={() => setDeclining(true)}>Decline</button>
          </>
        ) : null}
        {declining ? (
          <div className="w-full space-y-2">
            <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason shown to the customer, e.g. fully booked" autoFocus />
            <div className="flex gap-2">
              <button type="button" className={btn.danger} disabled={pending || reason.trim().length < 3} onClick={() => void run(async () => { await respond({ orderId: o._id, accept: false, reason }); setDeclining(false); })}>Decline and refund</button>
              <button type="button" className={btn.outline} disabled={pending} onClick={() => setDeclining(false)}>Back</button>
            </div>
          </div>
        ) : null}
        {o.status === "confirmed" ? <button type="button" className={btn.primary} disabled={pending} onClick={() => void run(() => preparing({ orderId: o._id }))}>Start preparing</button> : null}
        {o.status === "confirmed" || o.status === "preparing" ? <button type="button" className={btn.soft} disabled={pending} onClick={() => void run(() => complete({ orderId: o._id, outcome: "served" }))}>Served</button> : null}
        {o.status === "preparing" ? <button type="button" className={btn.outline} disabled={pending} onClick={() => void run(() => complete({ orderId: o._id, outcome: "no_show" }))}>Customer did not come</button> : null}
      </div>
    </li>
  );
}
