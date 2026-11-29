"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Banknote, Check, Lock } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { errorText } from "@/lib/errors";
import { pesoExact } from "@/lib/format";

import { button, card, ErrorNote, FareBreakdown, PageTitle } from "./tourist-ui";

type Method = "gcash" | "maya";

/** Pay the booking fee (demo provider). Credit is applied first; the TODA fare is cash to the driver. */
export function CheckoutPage() {
  const { bookingId } = useParams<{ bookingId: Id<"bookings"> }>();
  const router = useRouter();
  const booking = useQuery(api.bookings.get, { bookingId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const pay = useMutation(api.bookings.payBookingFee);
  const [method, setMethod] = useState<Method>("gcash");
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const inFlight = useRef(false);
  const autoConfirmed = useRef(false);

  const fee = booking ? booking.quote.bookingFee + booking.quote.deposit : 0;
  const pending = booking?.status === "pending_payment";
  const coveredByCredit = !!booking && credit !== undefined && pending && credit >= fee;

  async function submit(simulateFailure = false, creditOnly = false) {
    if (inFlight.current) return;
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

  // Credit that covers the whole fee needs no checkout: confirm once, with credit only (never charges a wallet).
  useEffect(() => {
    if (coveredByCredit && !autoConfirmed.current) {
      autoConfirmed.current = true;
      void submit(false, true);
    }
  });

  // Already paid or cancelled (e.g. opened again later): show the booking instead.
  useEffect(() => {
    if (booking && !pending) router.replace(`/dashboard/bookings/${bookingId}`);
  }, [booking, pending, bookingId, router]);

  if (!booking || credit === undefined || !pending) return <p className="text-muted">Loading…</p>;

  const creditApplied = Math.min(credit, fee);
  const toPay = fee - creditApplied;
  const feeName = booking.kind === "tour" ? "service" : "booking";

  if (toPay === 0 && !error) return <p className="text-muted">Your credit covers the fee. Confirming your booking…</p>;

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Checkout">Only the {feeName} fee is paid online. The fare goes to your driver in cash.</PageTitle>

      <div className="space-y-6">
        <section className={card}>
          <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">Payment summary · {booking.destinationName}</h2>
          <FareBreakdown kind={booking.kind} fare={booking.quote.fare} bookingFee={booking.quote.bookingFee} total={booking.quote.total} creditApplied={creditApplied} note={false} />
        </section>

        <fieldset className={card}>
          <legend className="sr-only">Pay with</legend>
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">Pay the {feeName} fee with</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["gcash", "GCash", "bg-primary"],
                ["maya", "Maya", "bg-success"],
              ] as const
            ).map(([value, name, tint]) => (
              <label key={value} className={`flex min-h-16 cursor-pointer items-center gap-4 rounded-2xl border bg-white px-5 ${method === value ? "border-primary ring-2 ring-primary/20" : "border-line"}`}>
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
        </fieldset>

        <section className="flex items-center gap-4 rounded-[2rem] bg-cream p-6">
          <Banknote size={24} className="text-success" aria-hidden />
          <div>
            <p className="font-bold text-ink">{pesoExact(booking.quote.fare)} cash to your driver</p>
            <p className="text-sm text-muted">Pay the TODA fare directly to the driver at the end of the trip.</p>
          </div>
        </section>

        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <div className="flex flex-col items-center gap-3">
          <button type="button" disabled={paying} onClick={() => void submit()} className={`${button.primary} w-full sm:w-auto sm:min-w-72`}>
            <Lock size={16} aria-hidden /> {paying ? "Paying…" : `Pay ${pesoExact(toPay)} ${feeName} fee`}
          </button>
          <button type="button" disabled={paying} onClick={() => void submit(true)} className="min-h-9 text-xs text-faint hover:text-muted">
            Demo: simulate a failed payment
          </button>
          <p className="flex items-center gap-2 text-xs text-faint">
            <Lock size={12} aria-hidden /> Demo checkout · no real money is charged
          </p>
        </div>
      </div>
    </div>
  );
}
