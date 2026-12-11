"use client";

import { api } from "@kadao/backend/api";
import { usePaginatedQuery, useQuery } from "convex/react";
import { CheckCircle2, Wallet } from "lucide-react";
import { useState } from "react";

import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { manilaDateTime, pesoExact } from "@/lib/format";
import { parsePesos } from "@/lib/money-input";

import { card, ErrorNote, LoadOlder, PageTitle } from "./tourist-ui";
import { PageLoading } from "@/components/ui/loading";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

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


/**
 * The tourist's wallet in one page: credit balance, how it was earned and spent, and cash-out
 * (P1-15): ask for in-app credit back in cash. Kadao staff send it by hand to the tourist's own
 * GCash, Maya or bank account and record the transfer; the tourist is notified with the reference.
 */
export function WalletPage() {
  const data = useQuery(api.refunds.mine, {});
  const history = usePaginatedQuery(api.refunds.historyPage, {}, { initialNumItems: 20 });
  const request = useKeyedMutation(api.refunds.request);
  const walletRefunds = useQuery(api.refundTransfers.mine, {});
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>("gcash");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentFor, setSentFor] = useState<number | null>(null);

  if (data === undefined) return <PageLoading label="Loading your credit…" />;
  const open = data.requests.find((r) => r.status === "requested");
  const amountText = amount ?? (data.cashable > 0 ? (data.cashable / 100).toFixed(2) : "");
  const centavos = parsePesos(amountText);
  const tooMuch = centavos !== null && centavos > data.cashable;
  const ready = !open && data.cashable > 0 && centavos !== null && !tooMuch && accountName.trim().length >= 2 && accountNumber.trim().length >= 4 && reason.trim().length >= 3;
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
      <PageTitle title="Wallet">
        Your Kadao credit comes from cancelled bookings and promos and is used first on your next booking. You can also cash it out, except promo credit:
        Kadao sends it to your own GCash, Maya or bank account and notifies you with the transfer reference.
      </PageTitle>

      <section className="mb-6 rounded-[1.75rem] bg-gradient-to-br from-blue-700 to-violet-700 p-5 text-white sm:p-6" aria-label="Your credit">
        <p className="flex items-center gap-2 text-xs font-bold tracking-widest text-white/90 uppercase"><Wallet size={16} aria-hidden /> Kadao credit</p>
        <p className="mt-1 text-4xl font-extrabold tabular-nums">{pesoExact(data.balance)}</p>
        <p className="mt-3 text-sm text-white/90">{open ? `Cash-out of ${pesoExact(open.amount)} is waiting for Kadao.` : data.balance > 0 ? (data.cashable > 0 ? "Used first on your next booking, or cash it out below." : "Used first on your next booking.") : "Credit from cancelled bookings and promos shows here."}</p>
        {data.promo > 0 ? <p className="mt-1 text-sm text-white/90">{pesoExact(data.promo)} is promo credit: it pays bookings and cannot be cashed out.</p> : null}
        {data.cashable > 0 && !open ? <a href="#cash-out" className="mt-4 inline-flex min-h-11 items-center rounded-2xl bg-white/20 px-4 text-sm font-bold text-white hover:bg-white/30">Cash out</a> : null}
      </section>

      {walletRefunds?.length ? (
        <section className={`${card} mb-6`} aria-labelledby="wallet-refunds">
          <h2 id="wallet-refunds" className="mb-3 text-lg font-bold text-ink">Refunds to GCash or Maya</h2>
          <ul className="divide-y divide-line">
            {walletRefunds.map((r) => (
              <li key={r._id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{r.reason}</p>
                  <p className="text-xs text-muted">{r.status === "sent" ? `Sent${r.sentAt ? ` ${manilaDateTime(r.sentAt)}` : ""} · reference ${r.reference}` : "Kadao is sending it back"}</p>
                </div>
                <span className="shrink-0 font-bold tabular-nums text-ink">{pesoExact(r.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={`${card} mb-6`} aria-labelledby="credit-history">
        <h2 id="credit-history" className="mb-3 text-lg font-bold text-ink">Credit history</h2>
        {history.status !== "LoadingFirstPage" && history.results.length === 0 ? <p className="text-sm text-muted">No credit yet.</p> : (
          <ul className="divide-y divide-line">
            {history.results.map((h) => (
              <li key={h._id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{h.label}</p>
                  <p className="text-xs text-muted">{manilaDateTime(h.at)}{h.balanceAfter !== null ? ` · balance ${pesoExact(h.balanceAfter)}` : ""}</p>
                </div>
                <span className={`shrink-0 font-bold tabular-nums ${h.amount >= 0 ? "text-success" : "text-ink"}`}>{h.amount >= 0 ? "+" : "−"}{pesoExact(Math.abs(h.amount))}</span>
              </li>
            ))}
          </ul>
        )}
        <LoadOlder status={history.status} onLoad={() => history.loadMore(20)} label="Show older" />
      </section>

      <h2 id="cash-out" className="mb-3 scroll-mt-24 text-xl font-extrabold text-ink">Cash out</h2>

      {sentFor !== null ? (
        <p role="status" className="mb-6 flex items-start gap-3 rounded-2xl bg-success-soft p-4 text-sm text-ink">
          <CheckCircle2 className="mt-0.5 shrink-0 text-success" size={18} aria-hidden />
          Request sent for {pesoExact(sentFor)}. Your credit stays in your account until Kadao sends the money, then you get a notification with the reference.
        </p>
      ) : null}

      {open ? null : data.cashable <= 0 ? (
        <p className={`${card} mb-6 text-muted`}>You have no credit to cash out right now.</p>
      ) : (
        <form onSubmit={(e) => void submit(e)} className={`${card} mb-6 space-y-5`} aria-label="Cash-out request">
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <label className="block text-sm font-semibold text-ink">
            Amount (₱)
            <Input inputMode="decimal" className={`min-h-11 rounded-2xl px-4 mt-1.5`} value={amountText} onChange={(e) => setAmount(e.target.value)} aria-describedby="amount-hint" />
            <span id="amount-hint" className={`mt-1 block text-xs ${tooMuch ? "text-danger" : "text-muted"}`}>
              {tooMuch ? "More than you can cash out." : `Up to ${pesoExact(data.cashable)}.`}
            </span>
          </label>

          <fieldset>
            <legend className="text-sm font-semibold text-ink">Send it to</legend>
            <RadioGroup value={method} onValueChange={(next) => setMethod(next as typeof method)} aria-label="Send it to" className="mt-2 grid gap-2 sm:grid-cols-3">
              {METHODS.map((m) => (
                <label key={m.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border px-4 text-sm font-semibold ${method === m.id ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                  <RadioGroupItem value={m.id} />
                  {m.label}
                </label>
              ))}
            </RadioGroup>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-ink">
              Account name
              <Input className={`min-h-11 rounded-2xl px-4 mt-1.5`} value={accountName} onChange={(e) => setAccountName(e.target.value)} autoComplete="name" maxLength={80} />
            </label>
            <label className="block text-sm font-semibold text-ink">
              {numberLabel}
              <Input className={`min-h-11 rounded-2xl px-4 mt-1.5`} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} inputMode={method === "bank" ? "text" : "tel"} maxLength={40} />
            </label>
          </div>
          <p className="-mt-2 text-xs text-muted">The account must be in your name. Kadao sends money only to the account you enter here.</p>

          <label className="block text-sm font-semibold text-ink">
            Why do you want cash?
            <Textarea className={`min-h-11 rounded-2xl px-4 mt-1.5 h-24 py-3`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="For example: my trip was cancelled and I'm leaving Bolinao." />
          </label>

          <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={!ready || pending}>
            {pending ? "Sending request…" : "Request cash-out"}
          </Button>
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

/** Old name: the cash-out page is now part of the wallet. */
export const CashOutPage = WalletPage;
