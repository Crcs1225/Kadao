"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { Id } from "@kadao/backend/dataModel";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { useAction } from "@/features/admin/use-action";
import { LoadOlder } from "@/features/tourist/tourist-ui";
import { manilaDateTime, pesoExact } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, dataColumns } from "@/components/ui/data-table";

export type Statement = FunctionReturnType<typeof api.payouts.mine>;
const ACCOUNT = { gcash: "GCash", maya: "Maya", bank: "Bank" } as const;

/** P2-15: the business's money on Kadao (restaurant, resort or guide): what it earned, owes back, has waiting and was paid. */
export function RestaurantPayouts() {
  const s = useQuery(api.payouts.mine, {});
  if (s === undefined) return <PageLoading />;
  return (
    <div className="space-y-6">
      {s.paused ? <Alert>Kadao paused your payouts: {s.paused.reason}. Contact the Kadao admin.</Alert> : null}
      <StatementTotals s={s} />
      <PayoutAccount current={s.account} />
      <StatementLines />
    </div>
  );
}

/** What each total means, per kind of business. */
const HINTS = {
  resort: { earned: "Deposits of completed stays", owed: "Guest pick-ups, taken from payouts", held: "Paid deposits of stays not completed yet (not earned)" },
  restaurant: { earned: "Served and no-show orders, event deposits", owed: "Claim refunds taken from payouts", held: "Paid orders not served yet (not earned)" },
  guide: { earned: "Your share of Kadao's fee on tours cancelled late", owed: "Nothing is taken from guides", held: "Not used for guides" },
} as const;

/** The five totals and the check that they balance (shared with the admin's view). */
export function StatementTotals({ s }: { s: Statement }) {
  const t = s.totals;
  const tiles = [
    { label: "Earned", value: t.earned, hint: HINTS[s.business.kind].earned },
    { label: "Owed to Kadao", value: t.deductions, hint: HINTS[s.business.kind].owed },
    { label: "Paid out", value: t.paidOut, hint: `${s.payoutCount} payout${s.payoutCount === 1 ? "" : "s"}` },
    { label: "Waiting to be paid", value: t.pending, hint: t.pending < 0 ? "You owe this: it comes off your next earnings, or pay Kadao directly" : "Goes out with the next payout" },
    { label: "Held", value: t.held, hint: HINTS[s.business.kind].held },
  ];
  return (
    <Section title="Your money on Kadao">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {tiles.map((x) => (
          <div key={x.label} className="rounded-card border border-line p-4">
            <dt className="text-xs font-bold uppercase tracking-widest text-muted">{x.label}</dt>
            <dd className={`mt-1 text-xl font-extrabold tabular-nums ${x.value < 0 ? "text-danger" : "text-ink"}`}>{pesoExact(x.value)}</dd>
            <dd className="text-xs text-muted">{x.hint}</dd>
          </div>
        ))}
      </dl>
      {s.pendingDeductions.length ? (
        <div className="mt-4">
          <h3 className="text-sm font-bold text-ink">Owed to Kadao, not settled yet · {pesoExact(s.owedTotal)}</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {s.pendingDeductions.map((d, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2"><span>{d.reason} · {manilaDateTime(d.at)}</span><span className="tabular-nums">−{pesoExact(d.amount)}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className={`mt-3 text-xs ${t.reconciles ? "text-muted" : "text-danger"}`}>
        {t.reconciles ? `Earned ${pesoExact(t.earned)} − owed ${pesoExact(t.deductions)} = paid out ${pesoExact(t.paidOut)} + waiting ${pesoExact(t.pending)}.` : "These totals do not balance. Kadao has been told to check them."}
        {" "}Withholding tax is not applied yet; Kadao will tell you before it is.
      </p>
    </Section>
  );
}

function PayoutAccount({ current }: { current: Statement["account"] }) {
  const save = useMutation(api.payouts.setAccount);
  const { error, pending, run } = useAction();
  const [editing, setEditing] = useState(current === null);
  const [method, setMethod] = useState<"gcash" | "maya" | "bank">(current?.method ?? "gcash");
  const [accountName, setName] = useState(current?.accountName ?? "");
  const [accountNumber, setNumber] = useState("");
  return (
    <Section title="Payout account">
      {!editing && current ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm">{ACCOUNT[current.method]} · {current.accountName} · {current.accountNumber}</p>
          <Button type="button" variant="outline" onClick={() => setEditing(true)}>Change</Button>
        </div>
      ) : (
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await save({ account: { method, accountName, accountNumber } });
            setEditing(false);
            setNumber("");
          });
        }}>
          <label className="grid gap-1 text-sm font-semibold">
            Send to
            <Select value={method} onValueChange={(v) => setMethod(v as typeof method)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="gcash">GCash</SelectItem><SelectItem value="maya">Maya</SelectItem><SelectItem value="bank">Bank account</SelectItem>
            </SelectContent></Select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Account name
            <Input value={accountName} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {method === "bank" ? "Account number" : "Mobile number"}
            <Input inputMode="numeric" value={accountNumber} onChange={(e) => setNumber(e.target.value)} maxLength={40} />
          </label>
          {error ? <div className="sm:col-span-3"><Alert>{error}</Alert></div> : null}
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" disabled={pending || accountName.trim().length < 2 || accountNumber.trim().length < 4}>{pending ? "Saving…" : "Save payout account"}</Button>
            {current ? <Button type="button" variant="outline" onClick={() => setEditing(false)}>Cancel</Button> : null}
          </div>
          <p className="text-xs text-muted sm:col-span-3">Payouts go only to this account. Use an account in the business&apos;s or owner&apos;s name.</p>
        </form>
      )}
    </Section>
  );
}

/** Per-order lines and payouts, loaded page by page (shared with the admin's view, which passes the restaurant). */
type Line = FunctionReturnType<typeof api.payouts.linesPage>["page"][number];
const lineCol = dataColumns<Line>();
const LINE_COLUMNS = lineCol.columns([
  lineCol.accessor("label", { header: "What" }),
  lineCol.accessor("status", { header: "Status", cell: ({ getValue }) => getValue() === "held" ? <Pill tone="warning">Held</Pill> : <Pill tone="success">Earned</Pill> }),
  lineCol.accessor((l) => l.status === "held" ? l.share : l.earned, {
    id: "earned", header: "Earned", meta: { align: "right", className: "tabular-nums" },
    cell: ({ row: { original: l } }) => l.status === "held" ? <span className="text-muted">{pesoExact(l.share)}</span> : pesoExact(l.earned),
  }),
  lineCol.accessor("deducted", { header: "Refund owed", meta: { align: "right", className: "tabular-nums" }, cell: ({ getValue }) => getValue() ? `−${pesoExact(getValue())}` : "" }),
  lineCol.accessor((l) => l.payout ?? "", { id: "payout", header: "Payout", meta: { className: "font-mono text-xs" }, cell: ({ row: { original: l } }) => l.status === "held" ? "" : l.payout ?? "Waiting" }),
]);

export function StatementLines({ business }: { business?: { kind: "restaurant"; id: Id<"restaurants"> } | { kind: "resort"; id: Id<"resorts"> } | { kind: "guide"; id: Id<"guides"> } }) {
  const args = business ? { business } : {};
  const lines = usePaginatedQuery(api.payouts.linesPage, args, { initialNumItems: 25 });
  const payouts = usePaginatedQuery(api.payouts.payoutsPage, args, { initialNumItems: 10 });
  return (
    <>
      <Section title="Payments">
        {lines.status === "LoadingFirstPage" ? <PageLoading /> : lines.results.length === 0 ? <p className="text-sm text-muted">Nothing paid yet.</p> : (
          <DataTable label="Payments" data={lines.results} columns={LINE_COLUMNS} getRowId={(l) => l.chargeId} complete={lines.status === "Exhausted"} empty="Nothing paid yet."
            className="w-full min-w-[36rem] [&_td]:py-2 [&_th]:py-2" headClassName="text-xs uppercase text-muted" bodyClassName="divide-y divide-line" />
        )}
        <LoadOlder status={lines.status} onLoad={() => lines.loadMore(25)} label="Show older orders" />
      </Section>
      <Section title="Payouts">
        {payouts.status === "LoadingFirstPage" ? <PageLoading /> : payouts.results.length === 0 ? <p className="text-sm text-muted">No payouts yet.</p> : (
          <ul className="space-y-2">
            {payouts.results.map((p) => (
              <li key={p._id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-line p-3 text-sm">
                <span><b className="tabular-nums">{pesoExact(p.amount)}</b> to {ACCOUNT[p.account.method]} {p.account.accountNumber} · {manilaDateTime(p.at)}</span>
                <span className="text-muted">{pesoExact(p.gross)} earned{p.deductions ? ` − ${pesoExact(p.deductions)} refunds` : ""} · {p.charges} item{p.charges === 1 ? "" : "s"} · <span className="font-mono">{p.reference}</span></span>
              </li>
            ))}
          </ul>
        )}
        <LoadOlder status={payouts.status} onLoad={() => payouts.loadMore(10)} label="Show older payouts" />
      </Section>
    </>
  );
}
