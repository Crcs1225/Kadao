"use client";

import { api } from "@kadao/backend/api";
import { useConvex, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Download, Flag, Mail, MessageSquareText, Phone, Search, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DashboardHeading, DashboardMetric } from "@/components/ui/dashboard";
import { downloadText, toCsv } from "@/lib/csv";
import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { StayRefunds } from "./stay-refunds";
import { AdminLoadMore } from "./admin-pagination";
import { ADMIN_PADDING, adminSearchInput } from "./admin-table";
import { fareCentavos } from "./money-input";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Choice, Choices } from "@/components/ui/choices";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";

type Tab = "sendBack" | "requests" | "stays" | "balances" | "cancelled" | "history";
const TABS: { id: Tab; label: string }[] = [
  { id: "sendBack", label: "To send back" },
  { id: "requests", label: "Cash-out requests" },
  { id: "stays", label: "Stay deposits" },
  { id: "balances", label: "Credit balances" },
  { id: "cancelled", label: "Cancelled bookings" },
  { id: "history", label: "History" },
];
const METHOD = { gcash: "GCash", maya: "Maya", bank: "Bank", credit: "Credit", resort: "Resort" } as const;

type Balance = FunctionReturnType<typeof api.refunds.balances>["rows"][number];
type Customer = Pick<Balance, "profileId" | "name" | "phone" | "email">;
type Request = FunctionReturnType<typeof api.refunds.requests>["page"][number];
const balanceCol = dataColumns<Balance>();
const requestCol = dataColumns<Request>();
const cancelCol = dataColumns<FunctionReturnType<typeof api.refunds.cancellations>["page"][number]>();

/** Call, text or email the customer straight from the row (opens the phone or mail app). */
function ContactLinks({ c, amount }: { c: Customer; amount?: number }) {
  const subject = encodeURIComponent("Your Kadao credit");
  const body = encodeURIComponent(`Hi ${c.name}, this is Kadao about your${amount ? ` ${pesoExact(amount)}` : ""} in-app credit.`);
  const link = "inline-flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary hover:bg-primary/20";
  const off = "inline-flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-300";
  return (
    <div className="flex gap-1.5" aria-label={`Contact ${c.name}`}>
      {c.phone ? <a className={link} href={`tel:${c.phone.replace(/\s/g, "")}`} aria-label={`Call ${c.name}`} title={c.phone}><Phone size={15} aria-hidden /></a> : <span className={off} title="No phone number"><Phone size={15} aria-hidden /></span>}
      {c.phone ? <a className={link} href={`sms:${c.phone.replace(/\s/g, "")}?body=${body}`} aria-label={`Text ${c.name}`} title={c.phone}><MessageSquareText size={15} aria-hidden /></a> : <span className={off} title="No phone number"><MessageSquareText size={15} aria-hidden /></span>}
      {c.email ? <a className={link} href={`mailto:${c.email}?subject=${subject}&body=${body}`} aria-label={`Email ${c.name}`} title={c.email}><Mail size={15} aria-hidden /></a> : <span className={off} title="No email"><Mail size={15} aria-hidden /></span>}
    </div>
  );
}

function CustomerCell({ c }: { c: Customer }) {
  return (
    <>
      <p className="font-semibold text-ink">{c.name}</p>
      <p className="text-xs text-muted">{[c.phone, c.email].filter(Boolean).join(" · ") || "No contact details"}</p>
    </>
  );
}

/** `open`: the list a link asks for (`?tab=`); "missed" is the stays and tours nobody scanned, inside Stay deposits. */
export function RefundsPanel({ open }: { open?: string }) {
  const [tab, setTab] = useState<Tab>(open === "missed" ? "stays" : TABS.find((t) => t.id === open)?.id ?? "sendBack");
  const [cashout, setCashout] = useState<{ customer: Customer; balance: number } | null>(null);
  const overview = useQuery(api.refunds.overview, {});
  const balances = useQuery(api.refunds.balances, {});

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Refunds of QR payments wait under To send back: send each one from Kadao&apos;s wallet to the customer who paid, then record the transfer reference.
        Cash-outs are for customers who want their Kadao credit in cash; recording one takes the amount off their credit. Both are logged and the customer is told.
      </p>
      <section aria-label="Refund totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetric label="To send back" value={overview ? overview.toSendBack.toLocaleString("en-PH") : "—"} hint={overview ? `${pesoExact(overview.toSendBackAmount)} owed to customers` : undefined} />
        <DashboardMetric label="Open cash-out requests" value={overview ? overview.openRequests.toLocaleString("en-PH") : "—"} hint={overview ? `${pesoExact(overview.openAmount)} requested` : undefined} />
        <DashboardMetric label="Credit held by customers" value={balances ? pesoExact(balances.total) : "—"} hint={balances ? `${balances.rows.length.toLocaleString("en-PH")} customers with credit` : undefined} />
        <DashboardMetric label="Flagged for review" value={overview ? overview.flagged.toLocaleString("en-PH") : "—"} hint="3rd request or more in 30 days" />
      </section>

      <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Refunds and cash-outs">
        <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
          <DashboardHeading title="Refunds and cash-outs" icon={<Undo2 className="text-primary" aria-hidden="true" />} />
          <Choices value={String(tab)} aria-label="View" className="flex flex-wrap gap-2">
            {TABS.map((t) => (
              <Choice key={t.id} value={String(t.id)} onClick={() => setTab(t.id)}>
                {t.label}{t.id === "sendBack" && overview?.toSendBack ? ` (${overview.toSendBack})` : ""}{t.id === "requests" && overview?.openRequests ? ` (${overview.openRequests})` : ""}
              </Choice>
            ))}
          </Choices>
        </div>
        {tab === "sendBack" ? <SendBack /> : null}
        {tab === "requests" ? <Requests /> : null}
        {tab === "stays" ? <StayRefunds initial={open === "missed" ? "unscanned" : "requested"} /> : null}
        {tab === "balances" ? <Balances onCashout={(b) => setCashout({ customer: b, balance: b.cashable })} /> : null}
        {tab === "cancelled" ? <Cancelled onCashout={(customer, balance) => setCashout({ customer, balance })} /> : null}
        {tab === "history" ? <History /> : null}
      </Card>

      {cashout ? <CashoutDialog customer={cashout.customer} balance={cashout.balance} onClose={() => setCashout(null)} /> : null}
    </div>
  );
}

// ───────────── QR payments to send back ─────────────

type Transfer = FunctionReturnType<typeof api.refundTransfers.page>["page"][number];
const transferCol = dataColumns<Transfer>();

function SendBack() {
  const [view, setView] = useState<"waiting" | "sent">("waiting");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.refundTransfers.page, { status: view }, { initialNumItems: 20 });
  const [sending, setSending] = useState<Transfer | null>(null);
  const columns = useMemo(() => transferCol.columns([
    transferCol.accessor("name", { header: "Customer", cell: ({ row: { original: r } }) => <><CustomerCell c={r} /><p className="mt-1 text-xs text-muted">{manilaDateTime(r.at)}</p></> }),
    transferCol.accessor("amount", { header: "Amount", meta: { align: "right", className: "font-bold tabular-nums text-ink" }, cell: ({ getValue }) => pesoExact(getValue()) }),
    transferCol.accessor("method", { header: "Paid with", cell: ({ row: { original: r } }) => <><p className="text-ink">{METHOD[r.method]}</p><p className="font-mono text-xs text-muted">{r.paidReference}</p></> }),
    transferCol.accessor("reason", { header: "For", enableSorting: false, meta: { className: "max-w-xs whitespace-normal text-sm break-words" } }),
    transferCol.display({ id: "contact", header: "Contact", cell: ({ row: { original: r } }) => <ContactLinks c={r} /> }),
    transferCol.display({
      id: "action", header: view === "waiting" ? "Action" : "Sent", meta: { align: "right" },
      cell: ({ row: { original: r } }) => r.status === "waiting"
        ? <Button type="button" onClick={() => setSending(r)}>Mark sent</Button>
        : <><p className="font-mono text-xs text-ink">{r.reference}</p><p className="text-xs text-muted">{r.sentBy ?? "Staff"}{r.sentAt ? `, ${manilaDateTime(r.sentAt)}` : ""}</p></>,
    }),
  ]), [view]);
  return (
    <>
      <Choices value={String(view)} aria-label="Show" className="flex flex-wrap gap-2 px-5 pt-5 sm:px-8">
        <Choice value={String("waiting")} onClick={() => setView("waiting")}>Waiting</Choice>
        <Choice value={String("sent")} onClick={() => setView("sent")}>Sent</Choice>
      </Choices>
      <DataTable label="Refunds to send back" data={status === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(r) => r._id} complete={status === "Exhausted"}
        className={cn("mt-4 min-w-[52rem]", ADMIN_PADDING)} rowClassName={() => "align-top"} loadingText="Loading refunds…"
        empty={view === "waiting" ? "No refunds to send." : "None sent yet."} />
      <AdminLoadMore status={status} loadMore={loadMore} label="refunds" />
      {sending ? <SendBackDialog r={sending} onClose={() => setSending(null)} /> : null}
    </>
  );
}

function SendBackDialog({ r, onClose }: { r: Transfer; onClose: () => void }) {
  const send = useKeyedMutation(api.refundTransfers.send);
  const { error, pending, run } = useAction();
  const [reference, setReference] = useState("");
  return (
    <AdminDialog title={`Send ${pesoExact(r.amount)} back`} pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        void run(() => send({ transferId: r._id, reference })).then((ok) => { if (ok) onClose(); });
      }}>
        <p className="text-sm text-muted">
          In Kadao&apos;s {METHOD[r.method]}, find the payment <b className="text-ink">{r.paidReference}</b> and send {pesoExact(r.amount)} back to the number it came from. Then enter the transfer reference; {r.name} is told.
        </p>
        {error ? <Alert>{error}</Alert> : null}
        <label className="block text-sm font-semibold">
          Transfer reference
          <Input className="mt-1" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} placeholder="e.g. GCash ref 1234 567 890" autoFocus />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending || reference.trim().length < 3}>{pending ? "Saving…" : "Mark sent"}</Button>
        </div>
      </form>
    </AdminDialog>
  );
}

// ───────────── requests from customers ─────────────

function Requests() {
  const { results: rows, status, loadMore } = usePaginatedQuery(api.refunds.requests, { status: "requested" }, { initialNumItems: 20 });
  const [answer, setAnswer] = useState<{ r: Request; mode: "send" | "reject" } | null>(null);
  const columns = useMemo(() => requestCol.columns([
    requestCol.accessor("name", {
      header: "Customer",
      cell: ({ row: { original: r } }) => (
        <>
          <CustomerCell c={r} />
          <p className="mt-1 text-xs text-muted">{manilaDateTime(r.at)}</p>
          {r.flagged ? <Pill tone="danger"><Flag size={11} className="mr-1 inline" aria-hidden />Repeated requests</Pill> : null}
        </>
      ),
    }),
    requestCol.accessor("amount", {
      header: "Amount", meta: { align: "right", className: "tabular-nums" },
      cell: ({ row: { original: r } }) => <><p className="font-bold text-ink">{pesoExact(r.amount)}</p><p className="text-xs text-muted">balance {pesoExact(r.balance)}</p></>,
    }),
    requestCol.display({ id: "sendTo", header: "Send to", cell: ({ row: { original: r } }) => <><p className="text-ink">{METHOD[r.payout.method]}</p><p className="text-xs text-muted">{r.payout.accountName} · {r.payout.accountNumber}</p></> }),
    requestCol.accessor("reason", { header: "Reason", enableSorting: false, meta: { className: "max-w-xs whitespace-normal text-sm break-words" } }),
    requestCol.display({ id: "contact", header: "Contact", cell: ({ row: { original: r } }) => <ContactLinks c={r} amount={r.amount} /> }),
    requestCol.display({
      id: "action", header: "Action", meta: { align: "right", className: "space-x-2 whitespace-nowrap" },
      cell: ({ row: { original: r } }) => (
        <>
          <Button type="button" onClick={() => setAnswer({ r, mode: "send" })}>Mark sent</Button>
          <Button type="button" variant="outline" onClick={() => setAnswer({ r, mode: "reject" })}>Decline</Button>
        </>
      ),
    }),
  ]), []);
  return (
    <>
      <DataTable label="Open cash-out requests" data={status === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(r) => r._id} complete={status === "Exhausted"}
        className={cn("min-w-[56rem]", ADMIN_PADDING)} rowClassName={() => "align-top"} loadingText="Loading requests…"
        empty={"No open cash-out requests."} />
      <AdminLoadMore status={status} loadMore={loadMore} label="requests" />
      {answer ? <AnswerDialog r={answer.r} mode={answer.mode} onClose={() => setAnswer(null)} /> : null}
    </>
  );
}

function AnswerDialog({ r, mode, onClose }: { r: Request; mode: "send" | "reject"; onClose: () => void }) {
  const send = useKeyedMutation(api.refunds.send);
  const reject = useMutation(api.refunds.reject);
  const { error, pending, run } = useAction();
  const [text, setText] = useState("");
  const submit = async () => {
    const ok = await run(() => (mode === "send" ? send({ requestId: r._id, paymentRef: text }) : reject({ requestId: r._id, reason: text })));
    if (ok) onClose();
  };
  return (
    <AdminDialog title={mode === "send" ? `Mark ${pesoExact(r.amount)} as sent` : "Decline cash-out"} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        {mode === "send" ? (
          <p className="text-sm text-muted">
            Send {pesoExact(r.amount)} to <b className="text-ink">{r.payout.accountName}</b>, {METHOD[r.payout.method]} {r.payout.accountNumber}, then enter the transfer reference.
            This takes the amount off {r.name}&apos;s credit.
          </p>
        ) : <p className="text-sm text-muted">{r.name} keeps the credit and sees your reason.</p>}
        {error ? <Alert>{error}</Alert> : null}
        <label className="block text-sm font-semibold">
          {mode === "send" ? "Transfer reference" : "Reason shown to the customer"}
          {mode === "send"
            ? <Input className="mt-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. GCash ref 1234 567 890" autoFocus />
            : <Textarea className="mt-1 h-24 py-2" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoFocus />}
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="button" variant={mode === "send" ? "default" : "destructive"} disabled={pending || text.trim().length < 3} onClick={() => void submit()}>
            {pending ? "Saving…" : mode === "send" ? "Mark sent" : "Decline"}
          </Button>
        </div>
      </div>
    </AdminDialog>
  );
}

// ───────────── balances and cancelled bookings ─────────────

function Balances({ onCashout }: { onCashout: (b: Balance) => void }) {
  const [search, setSearch] = useState("");
  const data = useQuery(api.refunds.balances, { search: search.trim() || undefined });
  const columns = useMemo(() => balanceCol.columns([
    balanceCol.accessor("name", { header: "Customer", cell: ({ row: { original: b } }) => <CustomerCell c={b} /> }),
    balanceCol.accessor("balance", {
      header: "Credit", meta: { align: "right", className: "font-bold tabular-nums" },
      cell: ({ row: { original: b } }) => <>{pesoExact(b.balance)}{b.cashable < b.balance ? <p className="text-xs font-normal text-muted">{pesoExact(b.balance - b.cashable)} promo</p> : null}</>,
    }),
    balanceCol.accessor("lastActivity", { header: "Last activity", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ getValue }) => manilaDateTime(getValue()) }),
    balanceCol.display({ id: "contact", header: "Contact", cell: ({ row: { original: b } }) => <ContactLinks c={b} amount={b.balance} /> }),
    balanceCol.display({
      id: "action", header: "Action", meta: { align: "right" },
      cell: ({ row: { original: b } }) => b.openRequestId ? <Pill tone="primary">Has an open request</Pill> : b.cashable <= 0 ? <span className="text-xs text-muted">Promo credit only</span> : <Button type="button" variant="soft" onClick={() => onCashout(b)}>Record cash-out</Button>,
    }),
  ]), [onCashout]);
  return (
    <>
      <div className="flex justify-end px-5 pt-5 sm:px-8">
        <label className="relative w-full sm:w-72">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input type="search" aria-label="Search customers" placeholder="Search name, phone or email…" value={search} onChange={(e) => setSearch(e.target.value)} className={adminSearchInput} />
        </label>
      </div>
      <DataTable label="Customers with credit" data={data?.rows} columns={columns} getRowId={(b) => b.profileId} complete={true}
        className={cn("mt-4 min-w-[44rem]", ADMIN_PADDING)} loadingText="Loading balances…"
        empty={search ? "No customers match." : "No customer holds credit."} />
    </>
  );
}

function Cancelled({ onCashout }: { onCashout: (c: Customer, balance: number) => void }) {
  const { results: rows, status, loadMore } = usePaginatedQuery(api.refunds.cancellations, {}, { initialNumItems: 20 });
  const columns = useMemo(() => cancelCol.columns([
    cancelCol.accessor("at", { header: "Booked (Manila)", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ getValue }) => manilaDateTime(getValue()) }),
    cancelCol.accessor("name", { header: "Customer", cell: ({ row: { original: r } }) => <CustomerCell c={r} /> }),
    cancelCol.accessor("item", { header: "Booking", cell: ({ row: { original: r } }) => <><p className="text-ink">{r.item}</p><p className="text-xs capitalize text-muted">{r.kind} · paid by {METHOD[r.method]}</p></> }),
    cancelCol.accessor((r) => (r.toMethod ?? 0) + (r.credited ?? 0), {
      id: "refunded", header: "Refunded", meta: { align: "right", className: "tabular-nums" },
      cell: ({ row: { original: r } }) => (
        <>
          {r.toMethod ? <p className="font-bold">{pesoExact(r.toMethod)} <span className="text-xs font-normal text-muted">to {METHOD[r.method]}</span></p> : null}
          {r.credited ? <p className="font-bold">{pesoExact(r.credited)} <span className="text-xs font-normal text-muted">as credit</span></p> : null}
          {!r.toMethod && !r.credited ? <p className="text-muted">— <span className="block text-xs">{r.method === "resort" ? "resort paid the fee" : "nothing paid online"}</span></p> : null}
          <p className="text-xs text-muted">credit now {pesoExact(r.balance)}</p>
        </>
      ),
    }),
    cancelCol.display({ id: "contact", header: "Contact", cell: ({ row: { original: r } }) => <ContactLinks c={r} amount={r.balance} /> }),
    cancelCol.display({
      id: "action", header: "Action", meta: { align: "right" },
      cell: ({ row: { original: r } }) => r.cashable > 0 ? <Button type="button" variant="soft" onClick={() => onCashout(r, r.cashable)}>Record cash-out</Button> : <span className="text-xs text-muted">{r.balance > 0 ? "Promo credit only" : "No credit left"}</span>,
    }),
  ]), [onCashout]);
  return (
    <>
      <DataTable label="Paid bookings that were cancelled" data={status === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(r) => r.bookingId} complete={status === "Exhausted"}
        className={cn("min-w-[52rem]", ADMIN_PADDING)} loadingText="Loading cancelled bookings…"
        empty={status === "Exhausted" ? "No paid bookings were cancelled." : "No paid cancellations in the bookings checked so far."} />
      <AdminLoadMore status={status} loadMore={loadMore} label="cancelled bookings" />
    </>
  );
}

/** Record a cash-out arranged by phone, SMS or email, after sending the money by hand. */
function CashoutDialog({ customer, balance, onClose }: { customer: Customer; balance: number; onClose: () => void }) {
  const record = useKeyedMutation(api.refunds.recordCashout);
  const { error, pending, run } = useAction();
  const [amount, setAmount] = useState(String(balance / 100));
  const [method, setMethod] = useState<"gcash" | "maya" | "bank">("gcash");
  const [accountName, setAccountName] = useState(customer.name);
  const [accountNumber, setAccountNumber] = useState(customer.phone ?? "");
  const [paymentRef, setPaymentRef] = useState("");
  const [note, setNote] = useState("");
  const centavos = fareCentavos(amount);
  const valid = centavos !== null && centavos > 0 && centavos <= balance && accountName.trim().length >= 2 && accountNumber.trim().length >= 4 && paymentRef.trim().length >= 3;

  const submit = async () => {
    if (centavos === null) return;
    const ok = await run(() => record({ profileId: customer.profileId, amount: centavos, payout: { method, accountName, accountNumber }, paymentRef, note: note.trim() || undefined }));
    if (ok) onClose();
  };

  return (
    <AdminDialog title={`Cash-out for ${customer.name}`} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">Credit that can be cashed out: <b className="text-ink">{pesoExact(balance)}</b>. Send the money first, then record it with the transfer reference.</p>
        <ContactLinks c={customer} amount={balance} />
        {error ? <Alert>{error}</Alert> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold">Amount (₱)
            <Input inputMode="decimal" className="mt-1" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {centavos !== null && centavos > balance ? <span className="mt-1 block text-xs text-danger">More than the credit available.</span> : null}
          </label>
          <label className="block text-sm font-semibold">Sent by
            <Select value={method} onValueChange={(v) => setMethod(v as typeof method)}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="gcash">GCash</SelectItem><SelectItem value="maya">Maya</SelectItem><SelectItem value="bank">Bank transfer</SelectItem>
            </SelectContent></Select>
          </label>
          <label className="block text-sm font-semibold">Account name
            <Input className="mt-1" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold">{method === "bank" ? "Bank and account number" : "Mobile number"}
            <Input className="mt-1" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold sm:col-span-2">Transfer reference
            <Input className="mt-1" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="Reference from GCash, Maya or the bank" />
          </label>
          <label className="block text-sm font-semibold sm:col-span-2">Note (optional)
            <Input className="mt-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Called the guest on 29 Nov" maxLength={500} />
          </label>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={pending || !valid} onClick={() => void submit()}>{pending ? "Saving…" : "Record cash-out"}</Button>
        </div>
      </div>
    </AdminDialog>
  );
}

// ───────────── history ─────────────

function History() {
  const convex = useConvex();
  const [status, setStatus] = useState<"sent" | "rejected">("sent");
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.refunds.requests, { status }, { initialNumItems: 20 });
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const columns = useMemo(() => requestCol.columns([
    requestCol.accessor((r) => r.decidedAt ?? undefined, { id: "handled", header: "Handled (Manila)", sortUndefined: "last", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ row: { original: r } }) => r.decidedAt ? manilaDateTime(r.decidedAt) : "—" }),
    requestCol.accessor("name", { header: "Customer", cell: ({ row: { original: r } }) => <><CustomerCell c={r} />{r.flagged ? <Pill tone="danger">Repeated requests</Pill> : null}</> }),
    requestCol.accessor("amount", { header: "Amount", meta: { align: "right", className: "font-bold tabular-nums" }, cell: ({ getValue }) => pesoExact(getValue()) }),
    requestCol.display({
      id: "detail", header: status === "sent" ? "Sent to / reference" : "Reason", meta: { className: "max-w-sm whitespace-normal text-sm break-words" },
      cell: ({ row: { original: r } }) => status === "sent"
        ? <><p>{METHOD[r.payout.method]} · {r.payout.accountName} · {r.payout.accountNumber}</p><p className="font-mono text-xs text-muted">{r.paymentRef}</p></>
        : r.note,
    }),
    requestCol.accessor((r) => r.decidedBy ?? "", { id: "by", header: "By", cell: ({ row: { original: r } }) => <><p>{r.decidedBy ?? "—"}</p><p className="text-xs text-muted">{r.source === "staff" ? "Recorded by staff" : "Customer request"}</p></> }),
  ]), [status]);

  async function exportCsv() {
    setError(null);
    setExporting(true);
    try {
      const all = await convex.query(api.refunds.exportHistory, {});
      downloadText(`kadao-cashouts-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
        ["Requested (Manila)", "Customer", "Phone", "Email", "Amount (PHP)", "Status", "Source", "Method", "Account name", "Account number", "Transfer reference", "Handled by", "Handled (Manila)", "Reason / note", "Flagged"],
        all.map((r) => [manilaDateTime(r.at), r.name, r.phone ?? "", r.email ?? "", (r.amount / 100).toFixed(2), r.status, r.source, METHOD[r.payout.method], r.payout.accountName, r.payout.accountNumber, r.paymentRef ?? "", r.decidedBy ?? "", r.decidedAt ? manilaDateTime(r.decidedAt) : "", r.note ?? r.reason, r.flagged ? "yes" : ""]),
      ));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-8">
        <Choices value={String(status)} aria-label="Outcome" className="flex flex-wrap gap-2">
          <Choice value={String("sent")} onClick={() => setStatus("sent")}>Sent</Choice>
          <Choice value={String("rejected")} onClick={() => setStatus("rejected")}>Declined</Choice>
        </Choices>
        <Button type="button" variant="outline" className="inline-flex items-center gap-2" disabled={exporting} onClick={() => void exportCsv()}>
          <Download size={16} aria-hidden /> {exporting ? "Preparing…" : "Export CSV"}
        </Button>
      </div>
      {error ? <div className="px-5 pt-4 sm:px-8"><Alert>{error}</Alert></div> : null}
      <DataTable label="Cash-out history" data={pageStatus === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(r) => r._id} complete={pageStatus === "Exhausted"}
        className={cn("mt-4 min-w-[52rem]", ADMIN_PADDING)} rowClassName={() => "align-top"} loadingText="Loading history…"
        empty={status === "sent" ? "No cash-outs sent yet." : "No declined requests."} />
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="cash-outs" />
    </>
  );
}
