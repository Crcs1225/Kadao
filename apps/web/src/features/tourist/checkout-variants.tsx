"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import { BedDouble, CalendarDays, Users } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { CheckoutSteps, creditNote, PayMethods, PayPanel, SummaryCard, type PayMethod } from "./checkout-parts";
import { OrderLines } from "./restaurant-pages";
import { PageTitle } from "./tourist-ui";
import { PageLoading } from "@/components/ui/loading";

/** Shared submit state: one payment at a time, demo failure, errors. */
function usePay(pay: (simulateFailure: boolean) => Promise<{ status: "paid" | "failed" }>, onPaid: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const inFlight = useRef(false);
  const submit = async (simulateFailure = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setPaying(true);
    try {
      const r = await pay(simulateFailure);
      if (r.status === "failed") setError("Payment did not go through. You were not charged. Try again or use another method.");
      else onPaid();
    } catch (e) {
      setError(errorText(e));
    } finally {
      inFlight.current = false;
      setPaying(false);
    }
  };
  return { error, paying, submit };
}

/** Restaurant pre-order: the whole order + Kadao's fee online. Credit can pay only the fee. */
export function RestaurantCheckoutPage() {
  const { orderId } = useParams<{ orderId: Id<"restaurantOrders"> }>();
  const router = useRouter();
  const o = useQuery(api.restaurantOrders.get, { orderId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const payOrder = useKeyedMutation(api.restaurantOrders.pay);
  const [method, setMethod] = useState<PayMethod>("gcash");
  const detail = `/dashboard/restaurants/orders/${orderId}`;
  const [accepted, setAccepted] = useState(false);
  const { error, paying, submit } = usePay((simulateFailure) => payOrder({ orderId, method, simulateFailure }), () => router.replace(detail));

  useEffect(() => {
    if (o && o.status !== "pending_payment") router.replace(detail);
  }, [o, detail, router]);
  if (!o || credit === undefined || o.status !== "pending_payment") return <PageLoading />;

  const creditApplied = Math.min(credit, o.quote.bookingFee);
  const dueNow = o.quote.total - creditApplied;
  const usesCredit = creditNote(credit, creditApplied, "Kadao's booking fee (credit never pays the meal)");
  return (
    <div className="min-w-0">
      <CheckoutSteps first="Menu and visit" />
      <PageTitle title="Checkout">You pay the whole order and Kadao&apos;s booking fee now. The meal is held for the restaurant until you are served.</PageTitle>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <SummaryCard title={o.restaurant.name} type={{ kind: "restaurant" }}>
          <p className="mb-4 flex items-center gap-2 text-sm text-muted"><CalendarDays size={16} aria-hidden />{{ dine_in: "Dine-in", pickup: "Pickup", delivery: "Delivery" }[o.fulfillment]} · {o.date} at {o.time}{o.fulfillment === "dine_in" ? ` · ${o.pax} pax` : ""}</p>
          {o.deliveryAddress ? <p className="mb-4 text-sm text-muted">Deliver to {o.deliveryAddress}</p> : null}
          <OrderLines o={o} />
        </SummaryCard>
        <PayPanel
          methods={<PayMethods value={method} onChange={setMethod} disabled={paying} label="Pay with" />}
          lines={[
            { label: "Order (to the restaurant)", amount: o.quote.itemsTotal },
            ...(o.quote.deliveryFee ? [{ label: "Delivery fee (to the restaurant)", amount: o.quote.deliveryFee }] : []),
            { label: "Kadao booking fee", amount: o.quote.bookingFee },
            ...(creditApplied ? [{ label: "Kadao credit (fee only)", amount: creditApplied, tone: "credit" as const }] : []),
          ]}
          dueNow={dueNow}
          error={error}
          paying={paying}
          payLabel={`Pay ${pesoExact(dueNow)}`}
          onPay={() => void submit(false)}
          onFail={() => void submit(true)}
          backHref="/dashboard/restaurants"
          backLabel="Back to restaurants"
          qr={{ kind: "restaurantOrder", id: orderId }}
          note={<span>{usesCredit ? <><strong className="text-ink">{usesCredit}</strong> </> : null}Demo checkout: no real money moves.</span>}
          accept={{
            checked: accepted, onChange: setAccepted,
            label: <>I understand: I can cancel for a full refund until the kitchen starts <strong>cooking</strong>. After that the order can&apos;t be cancelled, and if I don&apos;t {o.fulfillment === "delivery" ? "receive the delivery" : "come"}, the meal stays paid (no-show). <a href="/refunds" className="font-semibold text-primary underline">Refund rules</a></>,
          }}
        />
      </div>
    </div>
  );
}

const PLACE_LABEL = { resort: "resort", hotel: "hotel", transient: "transient" } as const;

/** Stay: deposit + Kadao's fee online once the place confirmed; the rest at check-in. */
/** Kadao's fee on a guided tour, paid online once the guide accepts; the guide is paid in cash on the day. */
export function GuideCheckoutPage() {
  const { guideBookingId } = useParams<{ guideBookingId: Id<"guideBookings"> }>();
  const router = useRouter();
  const tour = useQuery(api.guideFees.get, { guideBookingId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const payFee = useKeyedMutation(api.guideFees.pay);
  const [method, setMethod] = useState<PayMethod>("gcash");
  const back = `/dashboard/guides#${guideBookingId}`;
  const { error, paying, submit } = usePay((simulateFailure) => payFee({ guideBookingId, method, simulateFailure }), () => router.replace(back));

  useEffect(() => {
    if (tour && !tour.feeDue) router.replace(back);
  }, [tour, router, back]);
  if (!tour || credit === undefined || !tour.feeDue) return <PageLoading />;

  const creditApplied = Math.min(credit, tour.fee);
  const dueNow = tour.fee - creditApplied;
  const usesCredit = creditNote(credit, creditApplied, "Kadao's booking fee");
  return (
    <div className="min-w-0">
      <CheckoutSteps first="Guide accepted" />
      <PageTitle title="Confirm your tour">{tour.guideName} accepted. Pay Kadao&apos;s booking fee{tour.payBy ? ` by ${manilaDateTime(tour.payBy)}` : " now"} to confirm the tour; the guide&apos;s price is paid in cash on the day.</PageTitle>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <SummaryCard title={tour.guideName} type={{ kind: "guide" }}>
          <p className="flex items-center gap-2 text-sm text-ink"><CalendarDays size={16} className="text-primary" aria-hidden />{tour.date} · {tour.startTime}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted"><Users size={16} aria-hidden />{tour.groupSize} {tour.groupSize === 1 ? "person" : "people"}</p>
          <dl className="mt-4 space-y-1 rounded-2xl bg-white p-4 text-sm">
            {tour.quote.lines.map((l) => <div key={l.label} className="flex justify-between"><dt>{l.label}</dt><dd className="tabular-nums">{pesoExact(l.amount)}</dd></div>)}
          </dl>
        </SummaryCard>
        <PayPanel
          methods={<PayMethods value={method} onChange={setMethod} disabled={paying} label="Pay with" />}
          lines={[
            { label: "Kadao booking fee", amount: tour.fee },
            ...(creditApplied ? [{ label: "Kadao credit", amount: creditApplied, tone: "credit" as const }] : []),
          ]}
          dueNow={dueNow}
          later={{ label: "Cash to the guide on the day", amount: tour.quote.total }}
          error={error}
          paying={paying}
          payLabel={`Pay ${pesoExact(dueNow)} booking fee`}
          onPay={() => void submit(false)}
          onFail={() => void submit(true)}
          backHref={back}
          backLabel="Back to my guided tours"
          qr={{ kind: "guide", id: guideBookingId }}
          note={<span>{usesCredit ? <><strong className="text-ink">{usesCredit}</strong> </> : null}Demo checkout: no real money moves. Cancel 24 hours or more before the tour and the fee comes back; later, Kadao keeps it.</span>}
        />
      </div>
    </div>
  );
}

export function StayCheckoutPage() {
  const { stayId } = useParams<{ stayId: Id<"resortBookings"> }>();
  const router = useRouter();
  const stay = useQuery(api.resorts.getStay, { resortBookingId: stayId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const payDeposit = useKeyedMutation(api.resorts.payStayDeposit);
  const [method, setMethod] = useState<PayMethod>("gcash");
  const { error, paying, submit } = usePay((simulateFailure) => payDeposit({ resortBookingId: stayId, method, simulateFailure }), () => router.replace("/dashboard/stays"));

  useEffect(() => {
    if (stay && !stay.depositDue) router.replace("/dashboard/stays");
  }, [stay, router]);
  if (!stay || credit === undefined || !stay.depositDue || !stay.stayQuote) return <PageLoading />;

  const q = stay.stayQuote;
  const creditApplied = Math.min(credit, q.bookingFee);
  const dueNow = q.dueNow - creditApplied;
  const usesCredit = creditNote(credit, creditApplied, "Kadao's booking fee (credit never pays the deposit)");
  return (
    <div className="min-w-0">
      <CheckoutSteps first="Request confirmed" />
      <PageTitle title="Secure your stay">{stay.resortName} confirmed your dates. Pay the deposit and Kadao&apos;s fee{stay.payBy ? ` by ${manilaDateTime(stay.payBy)}` : " now"}; the rest is paid at check-in.</PageTitle>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <SummaryCard title={stay.resortName} type={{ kind: "stay", place: stay.resortKind }}>
          <p className="flex items-center gap-2 text-sm text-ink"><BedDouble size={16} className="text-primary" aria-hidden />{stay.roomName} · {q.nights} {q.nights === 1 ? "night" : "nights"}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted"><CalendarDays size={16} aria-hidden />{stay.checkIn} to {stay.checkOut}</p>
          <dl className="mt-4 space-y-1 rounded-2xl bg-white p-4 text-sm">
            <div className="flex justify-between"><dt>{stay.nightlyRate ? `${pesoExact(stay.nightlyRate)} × ${q.nights}` : "Stay"}</dt><dd className="tabular-nums">{pesoExact(q.stayTotal)}</dd></div>
            <div className="flex justify-between text-muted"><dt>Deposit now</dt><dd className="tabular-nums">{pesoExact(q.deposit)}</dd></div>
            <div className="flex justify-between text-muted"><dt>At check-in</dt><dd className="tabular-nums">{pesoExact(q.dueAtCheckIn)}</dd></div>
          </dl>
        </SummaryCard>
        <PayPanel
          methods={<PayMethods value={method} onChange={setMethod} disabled={paying} label="Pay with" />}
          lines={[
            { label: `Deposit (to the ${PLACE_LABEL[stay.resortKind]})`, amount: q.deposit },
            { label: "Kadao booking fee", amount: q.bookingFee },
            ...(creditApplied ? [{ label: "Kadao credit (fee only)", amount: creditApplied, tone: "credit" as const }] : []),
          ]}
          dueNow={dueNow}
          later={{ label: "Pay at check-in", amount: q.dueAtCheckIn }}
          error={error}
          paying={paying}
          payLabel={`Pay ${pesoExact(dueNow)} deposit and fee`}
          onPay={() => void submit(false)}
          onFail={() => void submit(true)}
          backHref="/dashboard/stays"
          backLabel="Back to stays"
          qr={{ kind: "stay", id: stayId }}
          note={<span>{usesCredit ? <><strong className="text-ink">{usesCredit}</strong> </> : null}Demo checkout: no real money moves. Cancelling after paying follows the place&apos;s own terms; contact them first.</span>}
        />
      </div>
    </div>
  );
}
