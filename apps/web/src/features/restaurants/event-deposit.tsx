"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import { useState } from "react";

import { creditNote, useDemoPaymentsAvailable } from "@/features/tourist/checkout-parts";
import { QrPay, useQrAccounts } from "@/features/tourist/qr-pay";
import { ErrorNote } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { pesoExact } from "@/lib/format";

type Method = "gcash" | "maya" | "card";
const METHODS: { id: Method; label: string }[] = [{ id: "gcash", label: "GCash" }, { id: "maya", label: "Maya" }, { id: "card", label: "Card" }];
const METHOD_NAME: Record<Method, string> = { gcash: "GCash", maya: "Maya", card: "card" };

type Payment = { method: Method; reference: string; charged: number; creditApplied: number; status: "held" | "released" | "refunded" } | null;

/** Q24: the deposit an accepted event asks, paid online with Kadao's fee. Held until the event is done. */
export function EventDeposit({ eventId, deposit, bookingFee, depositDue, payment, placeName }: {
  eventId: Id<"restaurantEvents">; deposit: number; bookingFee: number; depositDue: boolean; payment: Payment; placeName: string;
}) {
  const demoPaymentsAvailable = useDemoPaymentsAvailable();
  const qrAccounts = useQrAccounts();
  const pay = useKeyedMutation(api.restaurantEvents.payDeposit);
  const credit = useQuery(api.bookings.creditBalance, {}) ?? 0;
  const [method, setMethod] = useState<Method>("gcash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (deposit <= 0) return null;
  if (payment) {
    const text = payment.status === "refunded" ? "Deposit refunded to you." : payment.status === "released" ? "Deposit paid to the place after the event." : `Deposit paid by ${METHOD_NAME[payment.method]} (${payment.reference}). Kept safe until the event is done.`;
    return <p className="rounded-2xl bg-success-soft p-3 text-sm text-ink">{text} Paid {pesoExact(payment.charged + payment.creditApplied)}.</p>;
  }
  if (!depositDue) return <p className="text-sm text-muted">Deposit of {pesoExact(deposit)} was not paid in Kadao.</p>;
  // Credit is used first, on Kadao's fee only (never on the place's deposit).
  const creditApplied = Math.min(credit, bookingFee);
  const toPay = deposit + bookingFee - creditApplied;
  // Kadao's own QR codes take precedence once the Super Admin has set them up.
  const qrMode = toPay > 0 && (qrAccounts?.length ?? 0) > 0;
  if (!qrMode && !demoPaymentsAvailable) return <ErrorNote>Online deposit payments are currently unavailable.</ErrorNote>;
  const usesCredit = creditNote(credit, creditApplied, "Kadao's fee (credit never pays the deposit)");
  return (
    <div className="space-y-2 rounded-2xl border border-line p-3">
      <p className="text-sm text-ink">
        <span className="font-bold">Pay the deposit to hold the date:</span> {pesoExact(deposit)} for {placeName} + {pesoExact(bookingFee)} Kadao fee = <span className="font-bold">{pesoExact(deposit + bookingFee)}</span>
      </p>
      {usesCredit ? <p className="text-xs font-semibold text-ink">{usesCredit} You pay {pesoExact(toPay)}.</p> : null}
      <p className="text-xs text-muted">Kept safe until the event is done, then given to the place. If the place cancels, everything comes back to you. After paying, ask the place if you need to cancel.</p>
      {qrMode ? <QrPay subject={{ kind: "event", id: eventId }} amount={toPay} /> : <>
      <p className="text-xs text-muted">Demo checkout. No money is charged.</p>
      <div role="radiogroup" aria-label="Pay with" className="flex flex-wrap gap-2">
        {METHODS.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={method === m.id} onClick={() => setMethod(m.id)}
            className={`min-h-10 rounded-full border px-4 text-sm font-bold ${method === m.id ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>{m.label}</button>
        ))}
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <button type="button" disabled={busy} className="min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-white disabled:opacity-60" onClick={() => {
        setBusy(true);
        setError(null);
        pay({ eventId, method })
          .then((r) => { if (r.status === "failed") setError("The payment did not go through. Try again or use another method."); }, (e: unknown) => setError(errorText(e)))
          .finally(() => setBusy(false));
      }}>{busy ? "Paying…" : `Pay ${pesoExact(toPay)}`}</button>
      </>}
    </div>
  );
}
