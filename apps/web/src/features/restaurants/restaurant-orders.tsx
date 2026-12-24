"use client";

import { ConsoleSetupGate } from "@/features/auth/console-readiness";
import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { Id } from "@kadao/backend/dataModel";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CancelWithReason } from "@/components/ui/cancel-with-reason";
import { Alert, btn, Pill, Section } from "@/components/ui/console-ui";
import { fareCentavos } from "@/features/admin/money-input";
import { useAction } from "@/features/admin/use-action";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";
import { Loading } from "@/components/ui/loading";
import { CANCEL_REASON, canRecordNoShow, canStartCooking, clockLabel, COOK_WINDOW_MS, countOf, dayText, NO_SHOW_GRACE_MS } from "@kadao/core";
import { useNow } from "@/lib/use-now";
import { pinMapsUrl } from "@/lib/maps";
import { LoadOlder } from "@/features/tourist/tourist-ui";
import { RestaurantClaims } from "./restaurant-claims";
import { ChatToggle } from "@/features/chat/chat-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Choice, Choices } from "@/components/ui/choices";
import { CheckInScanButton } from "@/features/check-in/check-in-scanner";
import { mayServeWithoutScan } from "@kadao/core";

type Order = FunctionReturnType<typeof api.restaurantOrders.inboxPage>["page"][number];
type EventRow = FunctionReturnType<typeof api.restaurantEvents.inboxPage>["page"][number];

const HOW = { dine_in: "Dine-in", pickup: "Pickup", delivery: "Delivery" } as const;
const NEXT_LABEL: Record<string, string> = { preparing: "Start preparing", cooking: "Start cooking", ready: "Mark ready", out_for_delivery: "Out for delivery" };

const GROUPS = [
  { id: "new", label: "New", statuses: ["requested"] },
  { id: "active", label: "In the kitchen", statuses: ["confirmed", "preparing", "cooking", "ready", "out_for_delivery"] },
  { id: "done", label: "Done", statuses: ["served", "no_show", "declined", "expired", "cancelled"] },
] as const;

const TONE: Record<string, "primary" | "success" | "warning" | "danger" | "neutral"> = {
  requested: "warning", confirmed: "primary", preparing: "primary", cooking: "primary", ready: "success", out_for_delivery: "primary", served: "success", no_show: "danger", declined: "neutral", expired: "neutral", cancelled: "neutral",
};
const LABEL: Record<string, string> = {
  requested: "Waiting for you", confirmed: "Confirmed", preparing: "Preparing (customer can still cancel)", cooking: "Cooking", ready: "Ready", out_for_delivery: "Out for delivery", served: "Served", no_show: "No-show", declined: "Declined", expired: "Expired (not answered)", cancelled: "Cancelled by customer",
};

/** P2-13: the restaurant's pre-orders. Customers appear by first name only. */
export function RestaurantOrders() {
  return <ConsoleSetupGate><RestaurantOrdersContent /></ConsoleSetupGate>;
}

function RestaurantOrdersContent() {
  const [group, setGroup] = useState<(typeof GROUPS)[number]["id"]>("new");
  const counts = useQuery(api.restaurantOrders.inboxCounts, {});
  const { results: shown, status, loadMore } = usePaginatedQuery(api.restaurantOrders.inboxPage, { group }, { initialNumItems: 15 });
  const count = (id: (typeof GROUPS)[number]["id"]) => { const n = counts?.[id] ?? 0; return n >= 100 ? "99+" : n; };
  return (
    <>
    <RestaurantClaims />
    <Section title="Pre-orders">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-card bg-primary-soft p-4">
        <p className="text-sm text-ink">Dine-in and pickup: scan the customer&apos;s check-in QR when they arrive, and again when you hand over the ready order. The scans move the order on and are the proof they came; a ready order is served by one scan.</p>
        <CheckInScanButton />
      </div>
      <p className="mb-3 text-sm text-muted">Customers pay the whole order online; the money is held for you and released when you mark the order served (or no-show once cooking started). Move each order through preparing, cooking and ready: the customer sees every step and can cancel only until you start cooking. Declining or not answering in time refunds the customer in full.</p>
      <Choices value={String(group)} aria-label="Order status" className="mb-4 flex flex-wrap gap-2">
        {GROUPS.map((g) => (
          <Choice key={g.id} value={String(g.id)} onClick={() => setGroup(g.id)}>{g.label} ({count(g.id)})</Choice>
        ))}
      </Choices>
      {status === "LoadingFirstPage" ? <Loading /> : shown.length === 0 ? <p className="text-sm text-muted">No orders here.</p> : (
        <ul className="space-y-3">{shown.map((o) => <OrderCard key={o._id} o={o} />)}</ul>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(15)} label="Show older orders" />
    </Section>
    </>
  );
}

function OrderCard({ o }: { o: Order }) {
  const respond = useMutation(api.restaurantOrders.respond);
  const advance = useMutation(api.restaurantOrders.advance);
  const riders = useQuery(api.restaurants.mine, {})?.riders ?? [];
  const [riderId, setRiderId] = useState("");
  const complete = useMutation(api.restaurantOrders.complete);
  const cancel = useMutation(api.restaurantOrders.cancelByRestaurant);
  const { error, pending, run } = useAction();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const now = useNow(30_000);
  // Same rules as the server: tenant settings (Admin > Settings), defaults 3 hours before and 30 minutes after the visit.
  const rules = useQuery(api.restaurantOrders.kitchenRules, {});
  const cookWindowMs = (rules?.cookWindowMinutes ?? COOK_WINDOW_MS / 60_000) * 60_000;
  const graceMs = (rules?.noShowGraceMinutes ?? NO_SHOW_GRACE_MS / 60_000) * 60_000;
  const visit = Date.parse(`${o.date}T${o.time}:00+08:00`);
  const cookFrom = visit - cookWindowMs;
  const noShowFrom = visit + graceMs;
  return (
    <li className="rounded-card border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold text-ink">{o.guestFirstName} · {HOW[o.fulfillment]}{o.fulfillment === "dine_in" ? ` · ${o.pax} pax` : ""} · {dayText(o.date)} at {clockLabel(o.time)}</p>
          {o.deliveryAddress ? <p className="text-sm text-ink">Deliver to: {o.deliveryAddress}{o.deliveryPin ? <> · <a href={pinMapsUrl(o.deliveryPin)} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">Map pin</a></> : null}</p> : null}
          <p className="text-xs text-muted">Order {o.code}{o.respondBy && o.status === "requested" ? ` · answer by ${manilaDateTime(o.respondBy)}` : ""}</p>
        </div>
        <Pill tone={TONE[o.status] ?? "neutral"}>{LABEL[o.status] ?? o.status}</Pill>
      </div>
      <ul className="mt-3 space-y-0.5 text-sm">
        {o.items.map((i, index) => <li key={index} className="flex justify-between gap-3"><span className="min-w-0 break-words">{i.qty} × {i.name}</span><span className="tabular-nums">{pesoExact(i.price * i.qty)}</span></li>)}
        {o.quote.deliveryFee ? <li className="flex justify-between gap-3"><span>Your delivery fee</span><span className="tabular-nums">{pesoExact(o.quote.deliveryFee)}</span></li> : null}
        <li className="flex justify-between gap-3 border-t border-line pt-1 font-bold"><span>For you</span><span className="tabular-nums">{pesoExact(o.quote.itemsTotal + o.quote.deliveryFee)}</span></li>
      </ul>
      {o.note ? <p className="mt-2 rounded-input bg-cream p-2 text-sm">Note: {o.note}</p> : null}
      {o.declineReason ? <p className="mt-2 text-sm text-muted">Your reason: {o.declineReason}</p> : null}
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {o.status === "requested" && !declining ? (
          <>
            <Button type="button" disabled={pending} onClick={() => void run(() => respond({ orderId: o._id, accept: true }))}>Accept</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setDeclining(true)}>Decline</Button>
          </>
        ) : null}
        {declining ? (
          <div className="w-full space-y-2">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason shown to the customer, e.g. fully booked" autoFocus />
            <div className="flex gap-2">
              <Button type="button" variant="destructive" disabled={pending || reason.trim().length < 3} onClick={() => void run(async () => { await respond({ orderId: o._id, accept: false, reason }); setDeclining(false); })}>Decline and refund</Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setDeclining(false)}>Back</Button>
            </div>
          </div>
        ) : null}
        {o.next === "out_for_delivery" ? (
          <span className="flex w-full flex-wrap items-center gap-2">
            <Select value={riderId} onValueChange={(v) => setRiderId(v)}><SelectTrigger aria-label="Rider for this delivery" className="w-auto min-w-48"><SelectValue placeholder="Choose a rider…" /></SelectTrigger><SelectContent>
              {riders.filter((r) => r.active).map((r) => <SelectItem key={r._id} value={r._id}>{r.name} · {r.plate}</SelectItem>)}
            </SelectContent></Select>
            <Button type="button" disabled={pending || !riderId} onClick={() => void run(() => advance({ orderId: o._id, riderId: riderId as Id<"restaurantRiders"> }))}>Send out for delivery</Button>
          </span>
        ) : o.next === "cooking" && !canStartCooking(visit, now, cookWindowMs) ? (
          <span className="text-sm text-muted">Cooking can start from {manilaDateTime(cookFrom)}. Until then the customer can still cancel.</span>
        ) : o.next ? <Button type="button" disabled={pending} onClick={() => void run(() => advance({ orderId: o._id }))}>{NEXT_LABEL[o.next] ?? "Next step"}</Button> : null}
        {o.status === "out_for_delivery" && o.riderToken ? <RiderLink o={o} token={o.riderToken} /> : null}
        {o.status === "ready" && !mayServeWithoutScan({ fulfillment: o.fulfillment, date: o.date, checkedIn: o.checkedInAt !== null }, manilaToday()) ? <span className="text-sm font-semibold text-primary">Ready · scan the customer&apos;s QR to hand it over</span> : o.status === "ready" || o.status === "out_for_delivery" ? <Button type="button" variant="soft" disabled={pending} onClick={() => void run(() => complete({ orderId: o._id, outcome: "served" }))}>{{ dine_in: "Served", pickup: "Picked up", delivery: "Delivered" }[o.fulfillment]}</Button> : null}
        {o.checkedInAt === null && (o.status === "cooking" || o.status === "ready" || o.status === "out_for_delivery") && canRecordNoShow(visit, now, graceMs) ? <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => complete({ orderId: o._id, outcome: "no_show" }))}>Customer did not come</Button> : null}
        {(o.status === "cooking" || o.status === "ready") && !canRecordNoShow(visit, now, graceMs) ? <span className="text-xs text-muted">&ldquo;Customer did not come&rdquo; is available from {manilaDateTime(noShowFrom)}.</span> : null}
      </div>
      {(GROUPS[1].statuses as readonly string[]).includes(o.status) ? (
        <div className="mt-3"><CancelWithReason label="Cancel order" confirmLabel="Cancel and refund" note="The customer gets everything back, and you are not paid for this order." onCancel={(reason) => cancel({ orderId: o._id, reason })} /></div>
      ) : null}
      <div className="mt-3"><ChatToggle thread={{ kind: "order", id: o._id }} label="Message the customer" /></div>
    </li>
  );
}

const EVENT_TONE = { requested: "warning", accepted: "success", declined: "neutral", cancelled: "neutral", expired: "neutral" } as const;
const EVENT_LABEL = { requested: "Waiting for you", accepted: "Accepted", declined: "Declined", cancelled: "Cancelled", expired: "Date passed (not answered)" } as const;

/** P2-16: event-space inquiries. Answer with your terms and an optional online deposit (Q24), or a reason. */
export function RestaurantEvents() {
  const [open, setOpen] = useState(true);
  const [today] = useState(() => manilaToday());
  const { results: shown, status, loadMore } = usePaginatedQuery(api.restaurantEvents.inboxPage, { today, open }, { initialNumItems: 15 });
  const waitingCount = useQuery(api.restaurantEvents.waitingCount, {}) ?? 0;
  const waiting = waitingCount >= 100 ? "99+" : waitingCount;
  return (
    <Section title="Event inquiries">
      <div role="group" aria-label="Inquiry status" className="mb-4 flex flex-wrap gap-2">
        <Button type="button" aria-pressed={open} onClick={() => setOpen(true)} variant={open ? "default" : "outline"}>New ({waiting})</Button>
        <Button type="button" aria-pressed={!open} onClick={() => setOpen(false)} variant={!open ? "default" : "outline"}>Answered</Button>
      </div>
      {status === "LoadingFirstPage" ? <Loading /> : shown.length === 0 ? <p className="text-sm text-muted">No inquiries here.</p> : (
        <ul className="space-y-3">{shown.map((e) => <EventCard key={e._id} e={e} />)}</ul>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(15)} label="Show older inquiries" />
    </Section>
  );
}

function EventCard({ e }: { e: EventRow }) {
  const answer = useMutation(api.restaurantEvents.answer);
  const complete = useMutation(api.restaurantEvents.complete);
  const cancelByPlace = useMutation(api.restaurantEvents.cancelByPlace);
  const { error, pending, run } = useAction();
  const [reply, setReply] = useState("");
  const [depositText, setDepositText] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const deposit = depositText.trim() === "" ? 0 : fareCentavos(depositText);
  const today = manilaToday();
  return (
    <li className="rounded-card border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-ink">{e.occasion} · {countOf(e.guests, "guest")}</p>
          <p className="text-sm text-muted">{e.guestFirstName} · {dayText(e.date)} at {clockLabel(e.time)}</p>
        </div>
        <Pill tone={EVENT_TONE[e.status]}>{EVENT_LABEL[e.status]}</Pill>
      </div>
      {e.message ? <p className="mt-2 rounded-input bg-cream p-2 text-sm">{e.message}</p> : null}
      {e.reply ? <p className="mt-2 text-sm text-muted">{e.cancelledBy === "restaurant" ? "Why you cancelled" : "Your answer"}: {e.reply}</p> : null}
      {e.status === "cancelled" ? <p className="mt-1 text-xs text-muted">Cancelled by {e.cancelledBy === "restaurant" ? "you" : "the customer"}{e.payment?.status === "refunded" ? "; the deposit went back to the customer" : ""}.</p> : null}
      {e.deposit > 0 && e.status === "accepted" ? (
        <p className="mt-2 text-sm text-ink">
          Deposit {pesoExact(e.deposit)}: {e.payment ? (e.payment.status === "released" ? "paid to you" : "paid by the customer, released to you once the event is done") : e.depositDue ? "waiting for the customer to pay" : "not paid in Kadao"}
        </p>
      ) : null}
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      {e.status === "requested" ? (
        <div className="mt-3 space-y-2">
          <Textarea className="h-20 py-2" value={reply} maxLength={1000} onChange={(ev) => setReply(ev.target.value)} placeholder="Your terms (package, price per head) or why you cannot host it" />
          <label className="block text-sm font-semibold text-ink">Deposit paid in Kadao (₱, optional)
            <Input className="mt-1 max-w-40" inputMode="decimal" value={depositText} placeholder="0" onChange={(ev) => setDepositText(ev.target.value)} />
            <span className="mt-1 block text-xs font-normal text-muted">The customer pays it online with Kadao&apos;s booking fee on top. It is released to you once the event is done.</span>
          </label>
          {deposit === null ? <p className="text-sm text-danger">Enter the deposit in pesos, e.g. 5000.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={pending || reply.trim().length < 3 || deposit === null} onClick={() => void run(() => answer({ eventId: e._id, accept: true, reply, deposit: deposit ?? 0 }))}>Accept{deposit ? ` with ${pesoExact(deposit)} deposit` : ""}</Button>
            <Button type="button" variant="outline" disabled={pending || reply.trim().length < 3} onClick={() => void run(() => answer({ eventId: e._id, accept: false, reply }))}>Decline</Button>
          </div>
        </div>
      ) : null}
      {e.status === "accepted" && !e.completedAt ? (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {e.date <= today ? <Button type="button" disabled={pending} onClick={() => void run(() => complete({ eventId: e._id }))}>Mark event done</Button> : null}
            {!cancelling ? <Button type="button" variant="outline" disabled={pending} onClick={() => setCancelling(true)}>Cancel event</Button> : null}
          </div>
          {cancelling ? (
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-ink">Why you cancel (the customer sees this)
                <Input className="mt-1" maxLength={CANCEL_REASON.max} value={reason} onChange={(ev) => setReason(ev.target.value)} />
              </label>
              {e.payment ? <p className="text-xs text-muted">The customer gets the deposit and Kadao&apos;s fee back in full.</p> : null}
              <div className="flex gap-2">
                <Button type="button" variant="destructive" disabled={pending || reason.trim().length < 3} onClick={() => void run(async () => { await cancelByPlace({ eventId: e._id, reason }); setCancelling(false); })}>Cancel the event</Button>
                <Button type="button" variant="outline" onClick={() => setCancelling(false)}>Back</Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {e.completedAt ? <p className="mt-2 text-xs text-muted">Event done.</p> : null}
      <div className="mt-3"><ChatToggle thread={{ kind: "event", id: e._id }} label="Message the customer" /></div>
    </li>
  );
}

/** The link the rider opens to share GPS with the customer: copy it or text it to the rider. */
function RiderLink({ o, token }: { o: Order; token: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? `/rider/${token}` : `${window.location.origin}/rider/${token}`;
  const sms = `sms:${o.rider?.phone ?? ""}?body=${encodeURIComponent(`Kadao delivery ${o.code}: open ${url} and tap "Start sharing my location".`)}`;
  return (
    <div className="w-full rounded-input border border-line bg-cream p-3 text-sm">
      <p className="font-semibold text-ink">Out with {o.rider?.name ?? "your rider"}{o.rider?.location ? " · sharing location" : " · not sharing location yet"}</p>
      <p className="mt-1 break-all text-xs text-muted">{url}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}>{copied ? "Copied" : "Copy rider link"}</Button>
        <a className={btn.outline} href={sms}>Text it to the rider</a>
      </div>
    </div>
  );
}

