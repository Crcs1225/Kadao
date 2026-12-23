"use client";

import { DetailUnavailable } from "@/components/ui/detail-unavailable";
import { ListingContacts } from "@/features/site/listing-contacts";
import { ListingInquiryForm } from "@/features/site/listing-inquiry-form";
import { api } from "@kadao/backend/api";
import { clockLabel, countOf, dayText, isFreshPoint, openAt, weekdayOf } from "@kadao/core";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, ArrowRight, Clock3, MapPin, PartyPopper, Phone, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";

import { useCart } from "@/features/restaurants/cart";
import { EventDeposit } from "@/features/restaurants/event-deposit";
import { METHOD_ICON, METHOD_LABEL, RestaurantDirectory } from "@/features/restaurants/restaurant-directory";
import { cartLines, RestaurantMenu, type RestaurantDetail } from "@/features/restaurants/restaurant-menu";
import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { manilaDate, manilaDateTime, manilaToday, pesoExact } from "@/lib/format";
import { useNow } from "@/lib/use-now";

import { TypeBadge } from "./checkout-parts";
import { OrderClaim } from "./order-claim";
import { button, card, ErrorNote, PageTitle } from "./tourist-ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { PageLoading } from "@/components/ui/loading";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ChatToggle } from "@/features/chat/chat-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckInPassButton } from "@/features/check-in/check-in-pass";

type Order = FunctionReturnType<typeof api.restaurantOrders.get>;
type Method = RestaurantDetail["methods"][number];

export const ORDER_STATUS: Record<string, { label: string; className: string }> = {
  pending_payment: { label: "Unpaid", className: "bg-warning-soft text-warning" },
  requested: { label: "Waiting for the restaurant", className: "bg-primary-soft text-primary" },
  confirmed: { label: "Confirmed", className: "bg-success-soft text-success" },
  preparing: { label: "Being prepared", className: "bg-success-soft text-success" },
  cooking: { label: "Cooking", className: "bg-success-soft text-success" },
  ready: { label: "Ready", className: "bg-success-soft text-success" },
  out_for_delivery: { label: "On the way", className: "bg-success-soft text-success" },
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

const EVENT_STATUS: Record<string, { label: string; className: string }> = {
  requested: { label: "Waiting for the place", className: "bg-primary-soft text-primary" },
  accepted: { label: "Accepted", className: "bg-success-soft text-success" },
  declined: { label: "Declined", className: "bg-cream text-muted" },
  cancelled: { label: "Cancelled", className: "bg-cream text-muted" },
  expired: { label: "Not answered", className: "bg-cream text-muted" },
};

/** Orders that are over: nothing left to do or follow. */
const FINISHED_ORDER = new Set(["served", "no_show", "declined", "expired", "cancelled"]);

/**
 * Tourist area: restaurants first. The customer's own pre-orders and event inquiries are a short
 * overview that links to My bookings, already filtered; only what needs them (pay) is spelled out.
 */
export function RestaurantsBrowsePage() {
  return (
    <div className="min-w-0">
      <PageTitle title="Restaurants">Pre-order your meal for dine-in, pickup or delivery, or ask about an event place. You pay the order and a small booking fee online.</PageTitle>
      <CartNotice />
      <MyRestaurantBookings />
      <RestaurantDirectory basePath="/dashboard/restaurants" />
    </div>
  );
}

function MyRestaurantBookings() {
  const orders = useQuery(api.restaurantOrders.mine, {});
  const events = useQuery(api.restaurantEvents.mine, { today: manilaToday() });
  if (!orders || !events || orders.length + events.length === 0) return null;
  const openOrders = orders.filter((o) => !FINISHED_ORDER.has(o.status));
  const openEvents = events.filter((e) => (e.status === "requested" || e.status === "accepted") && !e.completedAt);
  // What waits for the customer: unpaid orders and deposits to pay. At most two, the rest is in My bookings.
  const toDo = [
    ...orders.filter((o) => o.status === "pending_payment").map((o) => ({ key: o._id, label: `Finish paying your order at ${o.restaurant.name}`, href: `/dashboard/checkout/restaurant/${o._id}` })),
    ...events.filter((e) => e.depositDue).map((e) => ({ key: e._id, label: `Pay the deposit for ${e.occasion} at ${e.restaurant.name}`, href: `/dashboard/restaurants/events/${e._id}` })),
  ];
  const link = "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink hover:border-primary/40 hover:text-primary";
  return (
    <section aria-label="Your restaurant bookings" className="mb-6 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/dashboard/bookings?type=restaurant" className={link}>
          <ShoppingBag size={16} className="text-primary" aria-hidden />Your pre-orders{openOrders.length ? ` · ${openOrders.length} open` : ""}<ArrowRight size={14} aria-hidden />
        </Link>
        {events.length ? (
          <Link href="/dashboard/bookings?type=event" className={link}>
            <PartyPopper size={16} className="text-primary" aria-hidden />Your event inquiries{openEvents.length ? ` · ${openEvents.length} open` : ""}<ArrowRight size={14} aria-hidden />
          </Link>
        ) : null}
      </div>
      {toDo.slice(0, 2).map((t) => (
        <Link key={t.key} href={t.href} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm font-semibold text-ink hover:text-primary">
          {t.label}<ArrowRight size={15} aria-hidden />
        </Link>
      ))}
    </section>
  );
}

function CartNotice() {
  const { cart, count } = useCart();
  if (!cart || count === 0) return null;
  return (
    <Link href={`/dashboard/restaurants/${cart.restaurantId}`} className={`${card} mb-6 flex flex-wrap items-center justify-between gap-3 hover:border-primary`}>
      <span className="inline-flex items-center gap-2 font-bold text-ink"><ShoppingBag size={18} className="text-primary" aria-hidden />Your cart: {count} {count === 1 ? "dish" : "dishes"} from {cart.restaurantName}</span>
      <span className="inline-flex items-center gap-1 text-sm font-bold text-primary">Continue <ArrowRight size={16} aria-hidden /></span>
    </Link>
  );
}

/** One event inquiry: the place's answer, the deposit to pay, cancel while allowed. Linked from My bookings. */
export function RestaurantEventPage() {
  const { eventId } = useParams<{ eventId: Id<"restaurantEvents"> }>();
  const e = useQuery(api.restaurantEvents.get, { eventId, today: manilaToday() });
  const cancel = useMutation(api.restaurantEvents.cancel);
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  if (e === undefined) return <PageLoading />;
  const st = EVENT_STATUS[e.status] ?? EVENT_STATUS.requested!;
  const canCancel = e.canCancel;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/bookings?type=event" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary"><ArrowLeft size={16} aria-hidden /> Your event inquiries</Link>
      <PageTitle title={e.occasion}>{e.restaurant.name}</PageTitle>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-sm font-bold text-primary"><PartyPopper size={16} aria-hidden /> Event place</span>
        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${st.className}`}>{st.label}</span>
      </div>
      <section className={`${card} space-y-4`}>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5"><Clock3 size={14} aria-hidden />{dayText(e.date)} at {clockLabel(e.time)} · {countOf(e.guests, "guest")}</span>
          {e.restaurant.address ? <span className="inline-flex items-center gap-1.5"><MapPin size={14} aria-hidden />{e.restaurant.address}</span> : null}
          {e.restaurant.phone ? <a href={`tel:${e.restaurant.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-primary underline"><Phone size={14} aria-hidden />{e.restaurant.phone}</a> : null}
        </p>
        {e.message ? <p className="text-sm text-ink"><span className="font-semibold">Your message:</span> {e.message}</p> : null}
        {e.reply ? <p className="rounded-2xl bg-cream p-3 text-sm text-ink">{e.restaurant.name}: {e.reply}</p> : null}
        <ChatToggle thread={{ kind: "event", id: e._id }} label="Message the place" />
        {e.status === "requested" ? <p className="text-sm text-muted">Waiting for {e.restaurant.name} to answer. You are told as soon as they do.</p> : null}
        {e.status === "accepted" || e.payment ? <EventDeposit eventId={e._id} deposit={e.deposit} bookingFee={e.bookingFee} depositDue={e.depositDue} payment={e.payment} placeName={e.restaurant.name} /> : null}
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        {canCancel ? (
          <Button type="button" variant="outline" size="lg" onClick={async () => {
            if (!(await confirm({ title: e.status === "accepted" ? "Cancel this event with the place?" : "Withdraw this inquiry?", confirmLabel: e.status === "accepted" ? "Cancel event" : "Withdraw inquiry", cancelLabel: "Keep it", danger: true }))) return;
            setError(null);
            cancel({ eventId: e._id }).catch((err: unknown) => setError(errorText(err)));
          }}>{e.status === "accepted" ? "Cancel event" : "Withdraw inquiry"}</Button>
        ) : null}
      </section>
    </div>
  );
}

function nextDays(n: number, from: number) {
  return Array.from({ length: n }, (_, i) => manilaDate(from + i * 24 * 60 * 60 * 1000));
}

/** Menu with the cart, then how and when → creates an unpaid order and opens its checkout. Or an event inquiry. */
export function RestaurantOrderPage() {
  const tenantSlug = useCatalogTenant();
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const params = useSearchParams();
  const r = useQuery(api.restaurants.get, { tenantSlug, restaurantId });
  const [tab, setTab] = useState<"order" | "event">(params.get("tab") === "event" ? "event" : "order");

  if (r === undefined) return <PageLoading />;
  if (r === null) return <DetailUnavailable title="This restaurant is not available" description="Check the link or choose another restaurant." href="/dashboard/restaurants" linkLabel="All restaurants" />;
  const showEvent = r.acceptsEvents && (tab === "event" || r.methods.length === 0);

  return (
    <div className="min-w-0">
      <Link href="/dashboard/restaurants" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary"><ArrowLeft size={16} aria-hidden /> Restaurants</Link>
      <PageTitle title={r.name}>{[r.cuisine, r.address, r.openingHours].filter(Boolean).join(" · ")}</PageTitle>
      {r.methods.length > 0 && r.acceptsEvents ? (
        <Tabs value={showEvent ? "event" : "order"} onValueChange={(next) => setTab(next as "order" | "event")} className="mb-6">
          <TabsList aria-label="Booking type" className="h-auto rounded-full border border-line bg-white p-1">
            {([["order", "Meal pre-order"], ["event", "Event place"]] as const).map(([id, label]) => (
              <TabsTrigger key={id} value={id} className="h-auto min-h-10 rounded-full px-4 font-bold text-ink data-[state=active]:bg-primary data-[state=active]:text-white">{label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      {showEvent ? <EventInquiry r={r} /> : r.methods.length === 0 ? (
        <>
          {r.menu.length > 0 ? <p className={`${card} mb-6 text-muted`}>Use the menu to plan your visit. Prices may change at the restaurant.</p> : null}
          <ListingContacts kind="restaurant" listingId={r._id} name={r.name} contacts={r.contacts} className="mb-6" />
          {r.freeListing ? <ListingInquiryForm kind="restaurant" listingId={r._id} name={r.name} className="mb-6" /> : null}
          <RestaurantMenu r={r} />
        </>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <RestaurantMenu r={r} />
          <OrderPanel r={r} />
        </div>
      )}
    </div>
  );
}

function OrderPanel({ r }: { r: RestaurantDetail }) {
  const router = useRouter();
  const create = useKeyedMutation(api.restaurantOrders.create);
  const { qty, clear } = useCart();
  const [openedAt] = useState(() => Date.now());
  const days = nextDays(14, openedAt);
  const [method, setMethod] = useState<Method>(r.methods[0]!);
  // 6:00 PM today is too soon after about 5 PM (orders need an hour's notice): default to tomorrow then.
  const [date, setDate] = useState(new Date(openedAt + 8 * 60 * 60 * 1000).getUTCHours() >= 17 ? days[1]! : days[0]!);
  const [time, setTime] = useState("18:00");
  const [pax, setPax] = useState(2);
  const [address, setAddress] = useState("");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  const lines = cartLines(r, qty);
  const itemsTotal = lines.reduce((sum, l) => sum + l.dish.price * l.qty, 0);
  const deliveryFee = method === "delivery" ? r.deliveryFee : 0;
  // The server refuses times outside the restaurant's weekly hours; say so before the customer tries.
  const closedThen = r.hours !== null && !openAt(r.hours, date, time);
  const ready = lines.length > 0 && !closedThen && (method !== "delivery" || address.trim().length >= 5);
  const timeLabel = { dine_in: "Arrival time", pickup: "Pickup time", delivery: "Delivery time" }[method];

  async function order() {
    if (inFlight.current || !ready) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const orderId = await create({
        restaurantId: r._id as Id<"restaurants">, date, time, note, fulfillment: method,
        pax: method === "dine_in" ? pax : 1,
        ...(method === "delivery" ? { deliveryAddress: address, ...(pin ? { deliveryPin: pin } : {}) } : {}),
        items: lines.map((l) => ({ menuItemId: l.dish._id as Id<"menuItems">, qty: l.qty })),
      });
      clear();
      router.push(`/dashboard/checkout/restaurant/${orderId}`);
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <section className={`${card} space-y-4 xl:sticky xl:top-8`} aria-labelledby="your-order">
      <h2 id="your-order" className="text-xl font-extrabold text-ink">Your order</h2>
      <div role="radiogroup" aria-label="How you get your meal" className="grid grid-cols-3 gap-2">
        {r.methods.map((m) => {
          const Icon = METHOD_ICON[m];
          return (
            <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => { setMethod(m); setError(null); }}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border px-2 text-sm font-bold ${method === m ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
              <Icon size={18} aria-hidden />{METHOD_LABEL[m]}
            </button>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">Date
          <Select value={date} onValueChange={(v) => setDate(v)}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent>{days.map((d) => <SelectItem key={d} value={d}>{d}{r.hours?.closedDays.includes(weekdayOf(d)) ? " (closed)" : ""}</SelectItem>)}</SelectContent></Select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">{timeLabel}<Input type="time" className="min-h-11 rounded-2xl px-4" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        {method === "dine_in" ? <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">People (pax)<Input type="number" min={1} max={30} className="min-h-11 rounded-2xl px-4" value={pax} onChange={(e) => setPax(Number(e.target.value))} /></label> : null}
      </div>
      {method === "delivery" ? (
        <label className="grid gap-1 text-sm font-bold text-ink">Delivery address
          <Input className="min-h-11 rounded-2xl px-4" value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} placeholder="Resort or building, street, barangay" />
          {r.deliveryArea ? <span className="text-xs font-normal text-muted">Delivers to: {r.deliveryArea}</span> : null}
        </label>
      ) : null}
      {method === "delivery" ? <DeliveryPinMap pin={pin} onChange={setPin} /> : null}
      <label className="grid gap-1 text-sm font-bold text-ink">Note for the restaurant<Input className="min-h-11 rounded-2xl px-4" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. no chili" /></label>
      <div className="rounded-2xl bg-cream p-4 text-sm">
        {lines.length === 0 ? <p className="text-muted">Add dishes from the menu.</p> : (
          <ul className="space-y-1">
            {lines.map((l) => <li key={l.dish._id} className="flex justify-between gap-3"><span className="min-w-0 break-words">{l.qty} × {l.dish.name}</span><span className="tabular-nums">{pesoExact(l.dish.price * l.qty)}</span></li>)}
            <li className="flex justify-between gap-3 border-t border-line pt-2 font-bold"><span>Order total</span><span className="tabular-nums">{pesoExact(itemsTotal)}</span></li>
            {deliveryFee ? <li className="flex justify-between gap-3"><span>Delivery fee (restaurant)</span><span className="tabular-nums">{pesoExact(deliveryFee)}</span></li> : null}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">Kadao&apos;s booking fee is added at checkout. Cancel for a full refund until the restaurant starts cooking; after that the meal stays paid.</p>
      </div>
      {closedThen ? <ErrorNote>{r.name} is closed then. Open {r.openingHours}.</ErrorNote> : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="button" size="lg" className="w-full" disabled={!ready || saving} onClick={() => void order()}>
        {saving ? "Creating order…" : "Continue to checkout"} <ArrowRight size={16} aria-hidden />
      </Button>
    </section>
  );
}

function EventInquiry({ r }: { r: RestaurantDetail }) {
  const request = useKeyedMutation(api.restaurantEvents.request);
  const [openedAt] = useState(() => Date.now());
  const [date, setDate] = useState(manilaDate(openedAt + 7 * 24 * 60 * 60 * 1000));
  const [time, setTime] = useState("17:00");
  const [guests, setGuests] = useState(20);
  const [occasion, setOccasion] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);

  if (sent) {
    return (
      <section className={`${card} max-w-2xl space-y-3`} role="status">
        <h2 className="text-xl font-extrabold text-ink">Inquiry sent</h2>
        <p className="text-sm text-muted">{r.name} will answer with its terms (package, deposit, how to pay). You get a notification, and the answer shows in Restaurants.</p>
        <Link href="/dashboard/restaurants" className={button.outline}>Back to restaurants</Link>
      </section>
    );
  }
  return (
    <section className={`${card} max-w-2xl space-y-4`} aria-labelledby="event-heading">
      <h2 id="event-heading" className="inline-flex items-center gap-2 text-xl font-extrabold text-ink"><PartyPopper size={20} className="text-primary" aria-hidden /> Event place inquiry</h2>
      <p className="text-sm text-muted">{r.eventDetails || `Up to ${r.eventCapacity} guests.`} Nothing is paid now: the place replies with its terms.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">Date<DatePicker className="min-h-11 rounded-2xl px-4" value={date} min={manilaDate(openedAt + 24 * 60 * 60 * 1000)} onChange={(day) => setDate(day)} /></label>
        <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">Start time<Input type="time" className="min-h-11 rounded-2xl px-4" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">Guests<Input type="number" min={2} max={r.eventCapacity} className="min-h-11 rounded-2xl px-4" value={guests} onChange={(e) => setGuests(Number(e.target.value))} /></label>
      </div>
      <label className="grid gap-1 text-sm font-bold text-ink">Occasion<Input className="min-h-11 rounded-2xl px-4" value={occasion} maxLength={80} onChange={(e) => setOccasion(e.target.value)} placeholder="Birthday, reunion, team dinner…" /></label>
      <label className="grid gap-1 text-sm font-bold text-ink">Message<Textarea className={`min-h-11 rounded-2xl px-4 h-28 py-2`} value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} placeholder="Food, setup or budget you have in mind (optional)" /></label>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="button" size="lg" disabled={saving || occasion.trim().length < 3} onClick={() => {
        setSaving(true);
        setError(null);
        request({ restaurantId: r._id as Id<"restaurants">, date, time, guests, occasion, message })
          .then(() => setSent(true), (e: unknown) => setError(errorText(e)))
          .finally(() => setSaving(false));
      }}>{saving ? "Sending…" : "Send inquiry"}</Button>
    </section>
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
  if (o === undefined) return <PageLoading />;
  const canCancel = o.canCancel;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/restaurants" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary"><ArrowLeft size={16} aria-hidden /> Restaurants</Link>
      <PageTitle title={`Order ${o.code}`}>{o.restaurant.name}</PageTitle>
      <div className="mb-6 flex flex-wrap items-center gap-3"><TypeBadge type={{ kind: "restaurant" }} /><OrderStatus status={o.status} /></div>
      <section className={`${card} space-y-4`}>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5"><Clock3 size={14} aria-hidden />{METHOD_LABEL[o.fulfillment]} · {dayText(o.date)} at {clockLabel(o.time)}{o.fulfillment === "dine_in" ? ` · ${o.pax} pax` : ""}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin size={14} aria-hidden />{o.fulfillment === "delivery" && o.deliveryAddress ? `Deliver to ${o.deliveryAddress}` : o.restaurant.address}</span>
          {o.restaurant.phone ? <a href={`tel:${o.restaurant.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-primary underline"><Phone size={14} aria-hidden />{o.restaurant.phone}</a> : null}
        </p>
        {o.phases.includes(o.status) ? <OrderTracker o={o} /> : null}
        {o.status !== "pending_payment" ? <ChatToggle thread={{ kind: "order", id: o._id }} label="Message the restaurant" /> : null}
        {o.rider && o.status === "out_for_delivery" ? <RiderCard rider={o.rider} pin={o.deliveryPin} /> : null}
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
        {["requested", "confirmed", "preparing", "cooking", "ready"].includes(o.status) && o.fulfillment !== "delivery" ? <CheckInPassButton kind="food" bookingId={o._id} /> : null}
        {o.status === "pending_payment" ? <Link href={`/dashboard/checkout/restaurant/${o._id}`} className={button.primary}>Pay now</Link> : null}
        {canCancel ? (
          confirming ? (
            <div className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">
              <p className="font-semibold">Cancel this order? You get a full refund because cooking has not started.</p>
              <div className="mt-3 flex gap-2">
                <Button type="button" variant="outline" size="lg" disabled={busy} onClick={() => setConfirming(false)}>Keep it</Button>
                <Button type="button" variant="destructive" size="lg" disabled={busy} onClick={() => { setBusy(true); setError(null); cancel({ orderId: o._id }).catch((e) => setError(errorText(e))).finally(() => { setBusy(false); setConfirming(false); }); }}>Cancel order</Button>
              </div>
            </div>
          ) : <Button type="button" variant="outline" size="lg" onClick={() => setConfirming(true)}>Cancel order</Button>
        ) : o.status === "cooking" || o.status === "ready" || o.status === "out_for_delivery" ? <p className="text-sm text-muted">The food is cooked for you, so this order can no longer be cancelled; it stays paid even if you do not come.</p> : null}
      </section>
      {o.status === "served" ? <div className="mt-6"><OrderClaim orderId={o._id} /></div> : null}
    </div>
  );
}

export function OrderLines({ o }: { o: Pick<Order, "items" | "quote" | "note"> }) {
  return (
    <div className="rounded-2xl bg-white p-4 text-sm">
      <ul className="space-y-1">
        {o.items.map((i, index) => <li key={index} className="flex justify-between gap-3"><span className="min-w-0 break-words">{i.qty} × {i.name}</span><span className="tabular-nums">{pesoExact(i.price * i.qty)}</span></li>)}
        <li className="flex justify-between gap-3 border-t border-line pt-2"><span>Order total</span><span className="tabular-nums">{pesoExact(o.quote.itemsTotal)}</span></li>
        {o.quote.deliveryFee ? <li className="flex justify-between gap-3 text-muted"><span>Delivery fee (restaurant)</span><span className="tabular-nums">{pesoExact(o.quote.deliveryFee)}</span></li> : null}
        <li className="flex justify-between gap-3 text-muted"><span>Kadao booking fee</span><span className="tabular-nums">{pesoExact(o.quote.bookingFee)}</span></li>
        <li className="flex justify-between gap-3 font-bold"><span>Total</span><span className="tabular-nums">{pesoExact(o.quote.total)}</span></li>
      </ul>
      {o.note ? <p className="mt-2 text-xs text-muted">Note: {o.note}</p> : null}
    </div>
  );
}

const READY_LABEL = { dine_in: "Table ready", pickup: "Ready for pickup", delivery: "Ready" } as const;
const DONE_LABEL = { dine_in: "Served", pickup: "Picked up", delivery: "Delivered" } as const;

function phaseLabel(phase: string, fulfillment: keyof typeof READY_LABEL) {
  if (phase === "ready") return READY_LABEL[fulfillment];
  if (phase === "served") return DONE_LABEL[fulfillment];
  return ({ confirmed: "Confirmed", preparing: "Preparing", cooking: "Cooking", out_for_delivery: "On the way" } as Record<string, string>)[phase] ?? phase;
}

/** Live phases of the order, like a food delivery app: updates as the kitchen moves it along. */
function OrderTracker({ o }: { o: Order }) {
  const current = o.phases.indexOf(o.status);
  const at = o.phaseAt as Record<string, number | undefined>;
  const hint = o.status === "confirmed" || o.status === "preparing"
    ? "You can still cancel for a full refund until cooking starts."
    : o.status === "cooking" ? "Your food is cooking. It can no longer be cancelled."
      : o.status === "ready" ? (o.fulfillment === "delivery" ? "Ready: it goes out for delivery soon." : `Ready: come any time${o.fulfillment === "pickup" ? " to pick it up" : ""}. Show code ${o.code}.`)
        : o.status === "out_for_delivery" ? "The restaurant's rider is on the way." : null;
  return (
    <div className="rounded-2xl bg-cream p-4" aria-live="polite">
      <ol className="grid gap-3 sm:flex sm:gap-0">
        {o.phases.map((phase, i) => {
          const done = i <= current;
          return (
            <li key={phase} className="flex items-center gap-3 sm:flex-1 sm:flex-col sm:gap-1 sm:text-center">
              <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${i === current ? "bg-primary text-white ring-4 ring-primary/20" : done ? "bg-primary text-white" : "bg-white text-muted ring-1 ring-line"}`}>{i + 1}</span>
              <span className="min-w-0">
                <span className={`block text-sm font-bold ${done ? "text-ink" : "text-muted"}`}>{phaseLabel(phase, o.fulfillment)}</span>
                {at[phase] ? <span className="block text-xs text-muted">{new Date(at[phase]!).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      {hint ? <p className="mt-3 text-sm font-semibold text-ink">{hint}</p> : null}
    </div>
  );
}

const DeliveryPinMap = dynamic(() => import("@/features/restaurants/delivery-pin-map").then((m) => m.DeliveryPinMap), { ssr: false, loading: () => <p className="text-sm text-muted">Loading map…</p> });
const LiveTripMap = dynamic(() => import("./live-trip-map").then((m) => m.LiveTripMap), { ssr: false, loading: () => <p className="text-sm text-muted">Loading map…</p> });

/** Who is bringing the order, and where they are (the rider's phone shares GPS while on the way). */
function RiderCard({ rider, pin }: { rider: NonNullable<Order["rider"]>; pin: Order["deliveryPin"] }) {
  const now = useNow();
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center gap-3">
        {rider.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={rider.photoUrl} alt={rider.name} className="size-14 shrink-0 rounded-full object-cover" />
        ) : <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary" aria-hidden>{rider.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>}
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink">{rider.name}</p>
          <p className="text-sm text-muted">{rider.vehicle} · plate <span className="font-mono font-bold text-ink">{rider.plate}</span></p>
        </div>
        <a href={`tel:${rider.phone}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-bold text-primary"><Phone size={16} aria-hidden /> Call</a>
      </div>
      {isFreshPoint(rider.location, now) ? <LiveTripMap pickup={null} dropoff={pin} driver={rider.location} driverLabel="Rider" /> : <p className="text-sm text-muted">The rider&apos;s location shows here once they share it.</p>}
    </div>
  );
}

