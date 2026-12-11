"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { TRIP_LABEL, VEHICLE_LABEL } from "@kadao/core";
import { useQuery } from "convex/react";
import { Banknote, Check, Lock, MapPin, Navigation, Wallet } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { creditNote, TypeBadge, useDemoPaymentsAvailable } from "./checkout-parts";
import { QrPay, useQrAccounts } from "./qr-pay";
import { card, ErrorNote, FareBreakdown, PageTitle } from "./tourist-ui";
import { PageLoading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";

type Method = "gcash" | "maya";

/**
 * Pay for a ride or tour. A private charter (2026-12-07) is paid in full here, fare included; older
 * cash-fare rides pay only the booking fee online. Credit is applied first.
 */
export function CheckoutPage() {
  const { bookingId } = useParams<{ bookingId: Id<"bookings"> }>();
  const router = useRouter();
  const booking = useQuery(api.bookings.get, { bookingId });
  const profile = useQuery(api.me.profile, {});
  const credit = useQuery(api.bookings.creditBalance, {});
  const demoPaymentsAvailable = useDemoPaymentsAvailable();
  const qrAccounts = useQrAccounts();
  const pay = useKeyedMutation(api.bookings.payBookingFee);
  const [method, setMethod] = useState<Method>("gcash");
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const inFlight = useRef(false);

  // Two-way ride: the way back is a linked ride paid in the same checkout.
  const returnLeg = booking?.returnLeg?.status === "pending_payment" ? booking.returnLeg : null;
  const onlineFor = (q: { prepaid?: boolean; total: number; bookingFee: number; deposit: number }) => (q.prepaid ? q.total : q.bookingFee + q.deposit);
  const fee = booking ? onlineFor(booking.quote) + (returnLeg ? onlineFor(returnLeg.quote) : 0) : 0;
  const prepaid = booking?.quote.prepaid === true;
  const pending = booking?.status === "pending_payment";

  async function submit(simulateFailure = false, creditOnly = false) {
    if (inFlight.current || (!creditOnly && !demoPaymentsAvailable)) return;
    inFlight.current = true;
    setError(null);
    setPaying(true);
    try {
      const r = await pay({ bookingId, method, simulateFailure, creditOnly });
      if (r.status === "failed") setError("Payment did not go through. You were not charged. Try again or use another method.");
      else router.replace(`/dashboard/bookings/${bookingId}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      inFlight.current = false;
      setPaying(false);
    }
  }

  // Already paid or cancelled (e.g. opened again later): show the booking instead.
  useEffect(() => {
    if (booking && !pending) router.replace(`/dashboard/bookings/${bookingId}`);
  }, [booking, pending, bookingId, router]);

  if (!booking || credit === undefined || !pending) return <PageLoading />;

  const creditApplied = Math.min(credit, fee);
  const toPay = fee - creditApplied;
  // Kadao's own QR codes take precedence once the Super Admin has set them up.
  const qrMode = toPay > 0 && (qrAccounts?.length ?? 0) > 0;
  const paymentUnavailable = toPay > 0 && !demoPaymentsAvailable && !qrMode;
  const feeName = prepaid ? "ride" : booking.kind === "tour" ? "service" : "booking";
  const feeWord = prepaid ? "price" : returnLeg ? "fees" : "fee";

  return (
    <div className="min-w-0">
      <ol aria-label="Booking progress" className="mb-6 flex flex-wrap gap-3 text-sm font-bold text-muted">
        <li className="rounded-full bg-white px-4 py-2">1. Trip info</li>
        <li aria-current="step" className="rounded-full bg-primary px-4 py-2 text-white">2. Payment</li>
      </ol>
      <PageTitle title="Checkout">
        {prepaid ? "Pay the full price online now. Kadao pays your driver; no cash on the day." : returnLeg ? "Both booking fees are paid online now. Each fare goes to that ride's driver in cash." : `Only the ${feeName} fee is paid online. The fare goes to your driver in cash.`}
      </PageTitle>
      <div className="-mt-4 mb-6"><TypeBadge type={booking.kind === "tour" ? { kind: "tour" } : { kind: "ride", twoWay: !!returnLeg || booking.charter?.tripType === "two_way" }} /></div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className={card}>
          <h2 className="mb-6 text-2xl font-extrabold text-ink">Trip summary</h2>
          <div className="mb-6 space-y-4">
            <p className="flex items-start gap-3"><MapPin size={20} className="shrink-0 text-primary" aria-hidden /><span><span className="block text-xs font-bold text-muted">Pickup</span>{booking.pickup}</span></p>
            <p className="flex items-start gap-3"><Navigation size={20} className="shrink-0 text-primary" aria-hidden /><span><span className="block text-xs font-bold text-muted">Destination</span>{booking.destinationName}</span></p>
            {booking.charter ? (
              <p className="rounded-2xl bg-primary-soft/60 p-3 text-sm text-ink">
                <strong>{TRIP_LABEL[booking.charter.tripType]}</strong> · {VEHICLE_LABEL[booking.charter.vehicle]} · private
                {booking.pickupAt ? <span className="block text-muted">Pickup {manilaDateTime(booking.pickupAt)}{booking.charter.returnAt ? `, way back ${manilaDateTime(booking.charter.returnAt)}` : ""}</span> : null}
              </p>
            ) : null}
            {returnLeg ? (
              <div className="rounded-2xl bg-primary-soft/60 p-4 text-sm">
                <p className="text-xs font-bold uppercase tracking-wider text-primary">Way back</p>
                <p className="mt-1 font-semibold text-ink">{returnLeg.pickup} → {returnLeg.destinationName}</p>
                <p className="text-muted">Pickup {returnLeg.pickupAt ? manilaDateTime(returnLeg.pickupAt) : ""} · fare {pesoExact(returnLeg.quote.fare)} cash · fee {pesoExact(returnLeg.quote.bookingFee)}</p>
              </div>
            ) : null}
          </div>
          {profile && <div className="mb-5 rounded-2xl bg-white p-4 text-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Booked by</p>
            <p className="mt-1 font-bold text-ink">{profile.name}</p>
          </div>}
          <FareBreakdown kind={booking.kind} fare={booking.quote.fare} bookingFee={booking.quote.bookingFee} deposit={booking.quote.deposit} total={booking.quote.total} creditApplied={creditApplied} note={false} prepaid={prepaid} />
          {prepaid ? null : <div className="mt-5 flex items-start gap-3 rounded-2xl bg-cream p-4 text-sm text-muted">
            <Banknote size={20} className="shrink-0 text-success" aria-hidden />
            <p><strong className="text-ink">{pesoExact(booking.quote.fare + (returnLeg?.quote.fare ?? 0))} cash {returnLeg ? "fares" : "fare"}.</strong> {returnLeg ? "Pay each driver at the end of their ride." : "Pay the driver at the end of the trip."}</p>
          </div>}
        </section>

        <section className="min-w-0 space-y-6 rounded-[2.5rem] border border-line bg-white p-5 shadow-soft sm:p-8">
          <h2 className="text-2xl font-extrabold text-ink">{toPay > 0 ? "Payment method" : "Paid with Kadao credit"}</h2>
          {qrMode ? <QrPay subject={{ kind: "booking", id: bookingId }} amount={toPay} /> : null}
          {toPay > 0 && demoPaymentsAvailable && !qrMode ? (<fieldset disabled={paying} className="min-w-0">
            <legend className="sr-only">Pay with</legend>
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">Pay the {feeName} fee with</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["gcash", "GCash", "bg-primary"],
                  ["maya", "Maya", "bg-success"],
                ] as const
              ).map(([value, name, tint]) => (
                <label key={value} className={`flex min-h-20 cursor-pointer items-center gap-3 rounded-3xl border bg-white px-4 focus-within:ring-2 focus-within:ring-primary ${method === value ? "border-primary ring-2 ring-primary/20" : "border-line"}`}>
                  <input type="radio" name="method" value={value} checked={method === value} onChange={() => setMethod(value)} className="sr-only" />
                  <span className={`flex size-10 items-center justify-center rounded-xl font-extrabold text-white ${tint}`}>{name[0]}</span>
                  <span className="flex-1">
                    <span className="block font-bold text-ink">{name}</span>
                    <span className="block text-xs text-muted">Demo wallet</span>
                  </span>
                  {method === value ? (
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary text-white">
                      <Check size={14} aria-hidden />
                    </span>
                  ) : null}
                </label>
              ))}
            </div>
          </fieldset>) : null}

          {!qrMode || credit > 0 ? <div className="rounded-3xl bg-cream p-5">
            <p className="flex items-center gap-2 font-bold text-ink"><Wallet size={18} aria-hidden /> {credit > 0 ? "Kadao credit" : "Payment"}</p>
            {credit > 0 ? <p className="mt-2 text-sm text-ink">{creditNote(credit, creditApplied, `the ${feeName} ${feeWord}`)}{toPay === 0 ? " Nothing is charged to GCash or Maya." : ""}</p> : null}
            {demoPaymentsAvailable && !qrMode && <p className="mt-2 text-sm text-muted">Demo checkout. No money is charged.</p>}
          </div> : null}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5">
            <span className="font-medium text-muted">Total payable online</span>
            <strong className="text-3xl text-ink">{pesoExact(toPay)}</strong>
          </div>

          {paymentUnavailable ? <ErrorNote>Online payments are currently unavailable.</ErrorNote> : error ? <ErrorNote>{error}</ErrorNote> : null}
          <div className="flex flex-col items-center gap-3">
            {qrMode ? null : <Button type="button" disabled={paymentUnavailable || paying} onClick={() => void submit(false, toPay === 0)} size="lg" className="w-full">
              <Lock size={16} aria-hidden /> {paymentUnavailable ? "Payment unavailable" : paying ? "Paying…" : toPay === 0 ? "Confirm with credit" : `Pay ${pesoExact(toPay)} ${feeName} ${feeWord}`}
            </Button>}
            {toPay > 0 && demoPaymentsAvailable && !qrMode ? (
              <button type="button" disabled={paying} onClick={() => void submit(true)} className="min-h-9 text-xs text-faint hover:text-muted">
                Demo: simulate a failed payment
              </button>
            ) : null}
            <Link href={`/dashboard/bookings/${bookingId}`} className="py-2 text-sm font-bold text-danger">Back to booking</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
