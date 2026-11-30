"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ArrowLeft, CheckCircle2, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@/lib/keyed-mutation";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { button, card, ErrorNote, input, PageTitle } from "./tourist-ui";

const METHODS = [
  { id: "gcash", label: "GCash", numberLabel: "GCash mobile number" },
  { id: "maya", label: "Maya", numberLabel: "Maya mobile number" },
  { id: "bank", label: "Bank account", numberLabel: "Bank and account number" },
] as const;
type Method = (typeof METHODS)[number]["id"];

const STATE: Record<string, { label: string; className: string }> = {
  requested: { label: "Waiting for Kadao", className: "bg-primary-soft text-primary" },
  sent: { label: "Sent", className: "bg-success-soft text-success" },
  rejected: { label: "Declined", className: "bg-cream text-muted" },
};

/** Pesos typed by the tourist to whole centavos, or null when not a positive amount. */
function toCentavos(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const c = Math.round(Number(t) * 100);
  return c > 0 ? c : null;
}

/**
 * P1-15: ask for in-app credit back in cash. Kadao staff send it by hand to the tourist's own
 * GCash, Maya or bank account and record the transfer; the tourist is notified with the reference.
 */
export function CashOutPage() {
  const data = useQuery(api.refunds.mine, {});
  const request = useKeyedMutation(api.refunds.request);
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>("gcash");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentFor, setSentFor] = useState<number | null>(null);

  if (data === undefined) return <p role="status" className="text-muted">Loading your credit…</p>;
  const open = data.requests.find((r) => r.status === "requested");
  const amountText = amount ?? (data.balance > 0 ? (data.balance / 100).toFixed(2) : "");
  const centavos = toCentavos(amountText);
  const tooMuch = centavos !== null && centavos > data.balance;
  const ready = !open && data.balance > 0 && centavos !== null && !tooMuch && accountName.trim().length >= 2 && accountNumber.trim().length >= 4 && reason.trim().length >= 3;
  const numberLabel = METHODS.find((m) => m.id === method)!.numberLabel;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || centavos === null || pending) return;
    setPending(true);
    setError(null);
    try {
      await request({ amount: centavos, reason, payout: { method, accountName, accountNumber } });
      setSentFor(centavos);
      setAmount(null);
      setReason("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary">
        <ArrowLeft size={16} aria-hidden /> Dashboard
      </Link>
      <PageTitle title="Cash out credit">
        Credit comes from cancelled bookings and promos, and pays your next booking fee automatically. If you would rather have it in cash,
        ask here: Kadao sends it by hand to your own GCash, Maya or bank account and notifies you with the transfer reference.
      </PageTitle>

      <section className={`${card} mb-6 flex flex-wrap items-center justify-between gap-4`} aria-label="Your credit">
        <div className="flex items-center gap-4">
          <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary"><Wallet aria-hidden /></span>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted">Your credit</p>
            <p className="text-3xl font-extrabold tabular-nums text-ink">{pesoExact(data.balance)}</p>
          </div>
        </div>
        {open ? <p className="rounded-2xl bg-primary-soft px-4 py-2 text-sm font-semibold text-primary">Request for {pesoExact(open.amount)} is waiting for Kadao</p> : null}
      </section>

      {sentFor !== null ? (
        <p role="status" className="mb-6 flex items-start gap-3 rounded-2xl bg-success-soft p-4 text-sm text-ink">
          <CheckCircle2 className="mt-0.5 shrink-0 text-success" size={18} aria-hidden />
          Request sent for {pesoExact(sentFor)}. Your credit stays in your account until Kadao sends the money, then you get a notification with the reference.
        </p>
      ) : null}

      {open ? null : data.balance <= 0 ? (
        <p className={`${card} mb-6 text-muted`}>You have no credit to cash out right now.</p>
      ) : (
        <form onSubmit={(e) => void submit(e)} className={`${card} mb-6 space-y-5`} aria-label="Cash-out request">
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <label className="block text-sm font-semibold text-ink">
            Amount (₱)
            <input inputMode="decimal" className={`${input} mt-1.5`} value={amountText} onChange={(e) => setAmount(e.target.value)} aria-describedby="amount-hint" />
            <span id="amount-hint" className={`mt-1 block text-xs ${tooMuch ? "text-danger" : "text-muted"}`}>
              {tooMuch ? "More than your credit." : `Up to ${pesoExact(data.balance)}.`}
            </span>
          </label>

          <fieldset>
            <legend className="text-sm font-semibold text-ink">Send it to</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {METHODS.map((m) => (
                <label key={m.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border px-4 text-sm font-semibold ${method === m.id ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                  <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="accent-primary" />
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-ink">
              Account name
              <input className={`${input} mt-1.5`} value={accountName} onChange={(e) => setAccountName(e.target.value)} autoComplete="name" maxLength={80} />
            </label>
            <label className="block text-sm font-semibold text-ink">
              {numberLabel}
              <input className={`${input} mt-1.5`} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} inputMode={method === "bank" ? "text" : "tel"} maxLength={40} />
            </label>
          </div>
          <p className="-mt-2 text-xs text-muted">The account must be in your name. Kadao sends money only to the account you enter here.</p>

          <label className="block text-sm font-semibold text-ink">
            Why do you want cash?
            <textarea className={`${input} mt-1.5 h-24 py-3`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="For example: my trip was cancelled and I'm leaving Bolinao." />
          </label>

          <button type="submit" className={`${button.primary} w-full sm:w-auto`} disabled={!ready || pending}>
            {pending ? "Sending request…" : "Request cash-out"}
          </button>
        </form>
      )}

      <section className={card} aria-labelledby="cashout-history">
        <h2 id="cashout-history" className="mb-4 text-lg font-bold text-ink">Your cash-out requests</h2>
        {data.requests.length === 0 ? (
          <p className="text-sm text-muted">No requests yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.requests.map((r) => (
              <li key={r._id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-bold tabular-nums text-ink">{pesoExact(r.amount)} · {METHODS.find((m) => m.id === r.method)?.label}</p>
                  <p className="text-xs text-muted">{manilaDateTime(r.at)}</p>
                  {r.status === "sent" && r.paymentRef ? <p className="mt-1 text-xs text-ink">Reference: <span className="font-mono">{r.paymentRef}</span></p> : null}
                  {r.status === "rejected" && r.note ? <p className="mt-1 text-xs text-ink">{r.note}</p> : null}
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATE[r.status]?.className ?? ""}`}>{STATE[r.status]?.label ?? r.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
