"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";

import { errorText } from "@/lib/errors";
import { manilaDate, manilaDateTime, manilaToday, pesoExact } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const ACCOUNT_LABEL = { gcash: "GCash", maya: "Maya", bank: "Bank account" } as const;
const STATE_LABEL = { due: "Due this payday", next_week: "Next payday", paid: "Paid" } as const;
const KIND_LABEL = { trip: "Trip", no_show: "No-show", late_cancel: "Late cancellation" } as const;

/** The driver's weekly pay: due on payday, next week's, each trip, the payments made and where pay goes. */
export function DriverFeeShareCard() {
  const data = useQuery(api.driverSettlements.mine, { onDate: manilaToday() });
  if (!data) return null;
  return (
    <section aria-labelledby="fee-share-title" className="mx-auto mb-6 max-w-3xl space-y-4 rounded-[2rem] border border-line bg-white p-6 shadow-soft">
      <div>
        <h2 id="fee-share-title" className="text-lg font-bold text-ink">Your weekly pay</h2>
        <p className="mt-1 text-sm text-muted">For each trip paid online: the fare less Kadao&apos;s commission, plus your part of the booking fee. Kadao pays every Monday for the week before (Monday to Sunday).</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-cream p-3"><dt className="text-xs font-semibold text-muted">Due this payday</dt><dd className="text-2xl font-extrabold tabular-nums text-ink">{pesoExact(data.due)}</dd></div>
        <div className="rounded-2xl bg-cream p-3"><dt className="text-xs font-semibold text-muted">Next payday{data.nextPayday ? ` (${manilaDate(data.nextPayday)})` : ""}</dt><dd className="text-xl font-bold tabular-nums">{pesoExact(data.upcoming)}</dd></div>
        <div className="rounded-2xl bg-cream p-3"><dt className="text-xs font-semibold text-muted">Paid so far</dt><dd className="text-xl font-bold tabular-nums">{pesoExact(data.settled)}</dd></div>
      </dl>
      <PayoutAccountForm account={data.account} holdUntil={data.accountOnHoldUntil} />
      {data.lines.length ? (
        <Collapsible>
          <CollapsibleTrigger className="block w-full text-left cursor-pointer text-sm font-bold text-ink">Trips ({data.lines.length})</CollapsibleTrigger>
          <CollapsibleContent><ul className="mt-2 divide-y divide-line text-sm">
            {data.lines.map((l) => (
              <li key={l.bookingId} className="flex justify-between gap-3 py-2">
                <span>{manilaDateTime(l.at)} · {KIND_LABEL[l.kind]} from {l.pickup}<span className="block text-xs text-muted">{STATE_LABEL[l.state]}</span></span>
                <span className="font-semibold tabular-nums">{pesoExact(l.amount)}</span>
              </li>
            ))}
          </ul></CollapsibleContent>
        </Collapsible>
      ) : null}
      {data.history.length ? (
        <div>
          <h3 className="text-sm font-bold text-ink">Payments</h3>
          <ul className="mt-1 space-y-1 text-sm text-muted">
            {data.history.map((h) => <li key={h.at}>{manilaDateTime(h.at)} · {pesoExact(h.amount)} for {h.trips} trips · {h.method} · {h.reference}</li>)}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function PayoutAccountForm({ account, holdUntil }: { account: { method: "gcash" | "maya" | "bank"; accountName: string; accountNumber: string } | null; holdUntil: number | null }) {
  const save = useMutation(api.driverSettlements.setMyPayoutAccount);
  const [editing, setEditing] = useState(account === null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true); setError("");
    try {
      await save({ method: String(form.get("method")) as "gcash" | "maya" | "bank", accountName: String(form.get("accountName") ?? ""), accountNumber: String(form.get("accountNumber") ?? "") });
      setEditing(false);
    } catch (failure) { setError(errorText(failure)); } finally { setPending(false); }
  }
  return (
    <div className="rounded-2xl border border-line p-4">
      <h3 className="text-sm font-bold text-ink">Where Kadao sends your pay</h3>
      {account && !editing ? (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{ACCOUNT_LABEL[account.method]} {account.accountNumber} · {account.accountName}</span>
          <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline text-primary" onClick={() => setEditing(true)}>Change</Button>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="mt-2 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold">Method<Select name="method" defaultValue={account?.method ?? "gcash"}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="gcash">GCash</SelectItem><SelectItem value="maya">Maya</SelectItem><SelectItem value="bank">Bank account</SelectItem></SelectContent></Select></label>
          <label className="text-xs font-semibold">Account name<Input name="accountName" className="min-h-11 rounded-2xl px-4" maxLength={80} autoComplete="name" required /></label>
          <label className="text-xs font-semibold">Account number<Input name="accountNumber" className="min-h-11 rounded-2xl px-4" maxLength={40} inputMode="numeric" autoComplete="off" required /></label>
          <div className="flex gap-2 sm:col-span-3">
            <Button className="rounded-full px-5 py-2 text-sm" disabled={pending}>{pending ? "Saving…" : "Save account"}</Button>
            {account ? <Button type="button" variant="outline" className="rounded-full px-5" onClick={() => setEditing(false)}>Cancel</Button> : null}
          </div>
          {account ? <p className="text-xs text-muted sm:col-span-3">For your safety, pay to a new account waits 48 hours after a change, and Kadao is told.</p> : null}
        </form>
      )}
      {holdUntil ? <p className="mt-2 text-xs font-semibold text-warning">Your account was changed: pay to it waits until {manilaDateTime(holdUntil)}.</p> : null}
      {!account ? <p className="mt-2 text-xs text-muted">Until you add an account, Kadao pays you in cash.</p> : null}
      {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
