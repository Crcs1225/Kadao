"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, ArrowRight, Clock3, MapPin, Minus, Phone, Plus, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { TENANT } from "@/features/site/site-parts";
import { errorText } from "@/lib/errors";
import { manilaDate, manilaDateTime, pesoExact } from "@/lib/format";

import { TypeBadge } from "./checkout-parts";
import { button, card, ErrorNote, input, PageTitle } from "./tourist-ui";

type Order = FunctionReturnType<typeof api.restaurantOrders.get>;

export const ORDER_STATUS: Record<string, { label: string; className: string }> = {
  pending_payment: { label: "Unpaid", className: "bg-warning-soft text-warning" },
  requested: { label: "Waiting for the restaurant", className: "bg-primary-soft text-primary" },
  confirmed: { label: "Confirmed", className: "bg-success-soft text-success" },
  preparing: { label: "Being prepared", className: "bg-success-soft text-success" },
  served: { label: "Served", className: "bg-cream text-muted" },
  no_show: { label: "No-show", className: "bg-danger-soft text-danger" },
  declined: { label: "Declined · refunded", className: "bg-cream text-muted" },
  expired: { label: "Not answered · refunded", className: "bg-cream text-muted" },
  cancelled: { label: "Cancelled", className: "bg-cream text-muted" },
};

export function OrderStatus({ status }: { status: string }) {
  const s = ORDER_STATUS[status] ?? ORDER_STATUS.requested!;
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${s.className}`}>{s.label}</span>;
}

/** Tourist area: the customer's pre-orders, then restaurants to order from. */
export function RestaurantsBrowsePage() {
  const restaurants = useQuery(api.restaurants.list, { tenantSlug: TENANT });
  const orders = useQuery(api.restaurantOrders.mine, {});
  return (
    <div className="min-w-0">
      <PageTitle title="Restaurants">Book a table and pre-order your meal so it is ready when you arrive. You pay the order and a small booking fee online.</PageTitle>
      {orders && orders.length > 0 ? (
        <section className={`${card} mb-6`} aria-labelledby="my-orders">
          <h2 id="my-orders" className="mb-3 text-xl font-extrabold text-ink">Your pre-orders</h2>
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o._id}>
                <Link href={o.status === "pending_payment" ? `/dashboard/checkout/restaurant/${o._id}` : `/dashboard/restaurants/orders/${o._id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 hover:text-primary">
                  <span>
                    <span className="block font-bold text-ink">{o.restaurant.name}</span>
                    <span className="text-sm text-muted">{o.date} at {o.time} · {o.pax} pax · {pesoExact(o.quote.total)}</span>
                  </span>
                  <OrderStatus status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {restaurants === undefined ? <p className="text-muted">Loading restaurants…</p> : restaurants.length === 0 ? <p className="text-muted">No restaurants are listed yet.</p> : (
        <ul className="grid gap-6 md:grid-cols-2">
          {restaurants.map((r) => (
            <li key={r._id}>
              <Link href={`/dashboard/restaurants/${r._id}`} className={`${card} flex h-full gap-4 transition-shadow hover:shadow-lg`}>
                {r.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.photoUrl} alt="" className="size-20 shrink-0 rounded-2xl object-cover" />
                ) : <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-pink/50"><UtensilsCrossed className="text-primary" aria-hidden /></span>}
                <span className="min-w-0">
                  <span className="block text-lg font-bold text-ink">{r.name}</span>
                  <span className="block text-sm font-semibold text-primary">{r.cuisine}</span>
                  <span className="mt-1 block text-xs text-muted">{r.address} · {r.openingHours}</span>
                  <span className="mt-2 block text-sm font-semibold text-ink">{r.acceptsPreorders ? "Takes pre-orders" : "Menu only"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function nextDays(n: number) {
  return Array.from({ length: n }, (_, i) => manilaDate(Date.now() + i * 24 * 60 * 60 * 1000));
}

/** Menu with quantities, then visit details → creates an unpaid order and opens its checkout. */
export function RestaurantOrderPage() {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const router = useRouter();
  const r = useQuery(api.restaurants.get, { tenantSlug: TENANT, restaurantId });
  const create = useMutation(api.restaurantOrders.create);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [date, setDate] = useState(nextDays(1)[0]!);
  const [time, setTime] = useState("18:00");
  const [pax, setPax] = useState(2);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  if (r === undefined) return <p className="text-muted">Loading…</p>;
  if (r === null) return <div className={card}><p className="font-bold text-ink">This restaurant is not available.</p><Link href="/dashboard/restaurants" className="mt-3 inline-block text-primary underline">All restaurants</Link></div>;

  const lines = r.menu.filter((i) => (qty[i._id] ?? 0) > 0);
  const itemsTotal = lines.reduce((sum, i) => sum + i.price * (qty[i._id] ?? 0), 0);
  const categories = [...new Set(r.menu.map((i) => i.category))];
  const set = (id: string, n: number) => setQty((cur) => ({ ...cur, [id]: Math.max(0, Math.min(50, n)) }));

  async function order() {
    if (inFlight.current || lines.length === 0) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const orderId = await create({
        restaurantId: r!._id, date, time, pax, note,
        items: lines.map((i) => ({ menuItemId: i._id as Id<"menuItems">, qty: qty[i._id]! })),
      });
      router.push(`/dashboard/checkout/restaurant/${orderId}`);
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="min-w-0">
      <Link href="/dashboard/restaurants" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary"><ArrowLeft size={16} aria-hidden /> Restaurants</Link>
      <PageTitle title={r.name}>{r.cuisine} · {r.address} · {r.openingHours}</PageTitle>
      {!r.acceptsPreorders ? <p className={`${card} mb-6 text-muted`}>This restaurant is not taking pre-orders right now. You can still see its menu.</p> : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          {categories.map((c) => (
            <section key={c} className={card} aria-labelledby={`c-${c}`}>
              <h2 id={`c-${c}`} className="mb-3 text-lg font-extrabold text-ink">{c}</h2>
              <ul className="divide-y divide-line">
                {r.menu.filter((i) => i.category === c).map((i) => (
                  <li key={i._id} className={`flex items-center gap-3 py-3 ${i.orderable ? "" : "opacity-60"}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-ink">{i.name} <span className="tabular-nums">· {pesoExact(i.price)}</span></span>
                      <span className="block text-xs text-muted">{[i.description, i.serves && i.serves > 1 ? `good for ${i.serves}` : "", i.available ? "" : "not available today"].filter(Boolean).join(" · ")}</span>
                    </span>
                    {i.orderable ? (
                      <span className="flex items-center gap-2">
                        <button type="button" aria-label={`Fewer ${i.name}`} className="grid size-10 place-items-center rounded-full border border-line" onClick={() => set(i._id, (qty[i._id] ?? 0) - 1)} disabled={!qty[i._id]}><Minus size={16} aria-hidden /></button>
                        <span className="w-6 text-center font-bold tabular-nums" aria-live="polite">{qty[i._id] ?? 0}</span>
                        <button type="button" aria-label={`More ${i.name}`} className="grid size-10 place-items-center rounded-full bg-primary text-white" onClick={() => set(i._id, (qty[i._id] ?? 0) + 1)}><Plus size={16} aria-hidden /></button>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <section className={`${card} space-y-4 xl:sticky xl:top-8`} aria-labelledby="visit">
          <h2 id="visit" className="text-xl font-extrabold text-ink">Your visit</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm font-bold text-ink">Date
              <select className={input} value={date} onChange={(e) => setDate(e.target.value)}>{nextDays(14).map((d) => <option key={d} value={d}>{d}</option>)}</select>
            </label>
            <label className="grid gap-1 text-sm font-bold text-ink">Time<input type="time" className={input} value={time} onChange={(e) => setTime(e.target.value)} /></label>
            <label className="grid gap-1 text-sm font-bold text-ink">People (pax)<input type="number" min={1} max={30} className={input} value={pax} onChange={(e) => setPax(Number(e.target.value))} /></label>
          </div>
          <label className="grid gap-1 text-sm font-bold text-ink">Note for the restaurant<input className={input} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. no chili" /></label>
          <div className="rounded-2xl bg-cream p-4 text-sm">
            {lines.length === 0 ? <p className="text-muted">Add dishes from the menu.</p> : (
              <ul className="space-y-1">
                {lines.map((i) => <li key={i._id} className="flex justify-between gap-3"><span>{qty[i._id]} × {i.name}</span><span className="tabular-nums">{pesoExact(i.price * qty[i._id]!)}</span></li>)}
                <li className="flex justify-between gap-3 border-t border-line pt-2 font-bold"><span>Order total</span><span className="tabular-nums">{pesoExact(itemsTotal)}</span></li>
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">Kadao&apos;s booking fee is added at checkout. Cancel for a full refund until the restaurant starts cooking; after that the meal stays paid.</p>
          </div>
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <button type="button" className={`${button.primary} w-full`} disabled={!r.acceptsPreorders || lines.length === 0 || saving} onClick={() => void order()}>
            {saving ? "Creating order…" : "Continue to checkout"} <ArrowRight size={16} aria-hidden />
          </button>
        </section>
      </div>
    </div>
  );
}

/** One pre-order: status, dishes, payment, cancel while allowed, call the restaurant. */
export function RestaurantOrderDetailPage() {
  const { orderId } = useParams<{ orderId: Id<"restaurantOrders"> }>();
  const o = useQuery(api.restaurantOrders.get, { orderId });
  const cancel = useMutation(api.restaurantOrders.cancel);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (o === undefined) return <p className="text-muted">Loading…</p>;
  const canCancel = o.status === "requested" || o.status === "confirmed";

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/restaurants" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary"><ArrowLeft size={16} aria-hidden /> Restaurants</Link>
      <PageTitle title={`Order ${o.code}`}>{o.restaurant.name}</PageTitle>
      <div className="mb-6 flex flex-wrap items-center gap-3"><TypeBadge type={{ kind: "restaurant" }} /><OrderStatus status={o.status} /></div>
      <section className={`${card} space-y-4`}>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5"><Clock3 size={14} aria-hidden />{o.date} at {o.time} · {o.pax} pax</span>
          <span className="inline-flex items-center gap-1.5"><MapPin size={14} aria-hidden />{o.restaurant.address}</span>
          {o.restaurant.phone ? <a href={`tel:${o.restaurant.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-primary underline"><Phone size={14} aria-hidden />{o.restaurant.phone}</a> : null}
        </p>
        <OrderLines o={o} />
        {o.declineReason ? <p className="rounded-2xl bg-cream p-3 text-sm text-ink">Restaurant&apos;s reason: {o.declineReason}</p> : null}
        {o.payment ? (
          <p className="text-sm text-muted">
            Paid {pesoExact(o.payment.charged)} by {o.payment.method === "card" ? "card" : o.payment.method === "gcash" ? "GCash" : "Maya"}{o.payment.creditApplied ? ` and ${pesoExact(o.payment.creditApplied)} Kadao credit` : ""} · ref <span className="font-mono">{o.payment.reference}</span>
            {o.payment.status === "refunded" ? ` · refunded ${pesoExact(o.payment.refunded)} to your ${o.payment.method === "card" ? "card" : o.payment.method === "gcash" ? "GCash" : "Maya"}${o.payment.creditApplied ? " and the credit to your Kadao credit" : ""}` : ""}
          </p>
        ) : null}
        {o.status === "requested" && o.respondBy ? <p className="text-sm text-muted">The restaurant answers by {manilaDateTime(o.respondBy)}; if not, you get a full refund.</p> : null}
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        {o.status === "pending_payment" ? <Link href={`/dashboard/checkout/restaurant/${o._id}`} className={button.primary}>Pay now</Link> : null}
        {canCancel ? (
          confirming ? (
            <div className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">
              <p className="font-semibold">Cancel this order? You get a full refund because the restaurant has not started cooking.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={button.outline} disabled={busy} onClick={() => setConfirming(false)}>Keep it</button>
                <button type="button" className={button.danger} disabled={busy} onClick={() => { setBusy(true); setError(null); cancel({ orderId: o._id }).catch((e) => setError(errorText(e))).finally(() => { setBusy(false); setConfirming(false); }); }}>Cancel order</button>
              </div>
            </div>
          ) : <button type="button" className={button.outline} onClick={() => setConfirming(true)}>Cancel order</button>
        ) : o.status === "preparing" ? <p className="text-sm text-muted">The kitchen has started: this order can no longer be cancelled.</p> : null}
      </section>
    </div>
  );
}

export function OrderLines({ o }: { o: Pick<Order, "items" | "quote" | "note"> }) {
  return (
    <div className="rounded-2xl bg-white p-4 text-sm">
      <ul className="space-y-1">
        {o.items.map((i) => <li key={i.name} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span className="tabular-nums">{pesoExact(i.price * i.qty)}</span></li>)}
        <li className="flex justify-between gap-3 border-t border-line pt-2"><span>Order total</span><span className="tabular-nums">{pesoExact(o.quote.itemsTotal)}</span></li>
        <li className="flex justify-between gap-3 text-muted"><span>Kadao booking fee</span><span className="tabular-nums">{pesoExact(o.quote.bookingFee)}</span></li>
        <li className="flex justify-between gap-3 font-bold"><span>Total</span><span className="tabular-nums">{pesoExact(o.quote.total)}</span></li>
      </ul>
      {o.note ? <p className="mt-2 text-xs text-muted">Note: {o.note}</p> : null}
    </div>
  );
}
