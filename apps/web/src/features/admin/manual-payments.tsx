"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useAction as useConvexAction, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { FileUp, QrCode } from "lucide-react";
import { useRef, useState } from "react";

import { Alert, Pill, Section, TableScroll } from "@/components/ui/console-ui";
import { UserFacingError } from "@/lib/errors";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { useAction } from "./use-action";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Status = "submitted" | "confirmed" | "rejected" | "returned";
const TABS: { status: Status; label: string }[] = [
  { status: "submitted", label: "To confirm" },
  { status: "confirmed", label: "Confirmed" },
  { status: "rejected", label: "Rejected" },
  { status: "returned", label: "Sent back" },
];

/**
 * QR payments customers say they sent (decided 2026-12-07, until a gateway is connected). Check each
 * one in Kadao's GCash or Maya app: same amount, same reference. Confirm pays the booking; reject (no
 * money found) or send back (money found, but the booking cannot use it) tells the customer why.
 */
export function ManualPaymentsPanel() {
  const [status, setStatus] = useState<Status>("submitted");
  const { results, status: pageStatus, loadMore } = usePaginatedQuery(api.manualPayments.page, { status }, { initialNumItems: 25 });
  const confirm = useMutation(api.manualPayments.confirm);
  const reject = useMutation(api.manualPayments.reject);
  const sendBack = useMutation(api.manualPayments.sendBack);
  const { error, pending, run } = useAction();
  const [rejecting, setRejecting] = useState<{ id: Id<"manualPayments">; how: "reject" | "return" } | null>(null);
  const [reason, setReason] = useState("");

  return (
    <Section variant="admin" title="QR payments" count={status === "submitted" ? results.length : undefined}>
      <p className="mb-4 text-sm text-muted">
        Open Kadao&apos;s wallet app and find each payment by its reference number. Confirm only when the amount matches. Confirming pays the booking (the driver is dispatched, the place is told); <b>Reject</b> when the money is not there; <b>Send back</b> when it is there but the booking cannot be paid (it then waits under Refunds until you send it).
      </p>
      <Tabs value={status} onValueChange={(next) => setStatus(next as typeof status)} className="mb-4">
        <TabsList aria-label="Payment status" className="h-auto flex-wrap rounded-full bg-cream p-1">
          {TABS.map((tab) => (
            <TabsTrigger key={tab.status} value={tab.status} className="h-auto min-h-9 rounded-full px-4 font-bold data-[state=active]:bg-white data-[state=active]:text-primary data-[state=active]:shadow-sm">{tab.label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {error ? <div className="mb-3"><Alert>{error}</Alert></div> : null}
      {pageStatus === "LoadingFirstPage" ? <p className="text-sm text-muted">Loading…</p> : results.length === 0 ? (
        <p className="text-sm text-muted">{status === "submitted" ? "Nothing to confirm." : "None yet."}</p>
      ) : (
        <TableScroll label="QR payments">
          <Table className="w-full min-w-[760px] text-left text-sm">
            <TableHeader className="text-xs uppercase tracking-wider text-muted">
              <TableRow><TableHead className="py-2 pr-3">Sent</TableHead><TableHead className="py-2 pr-3">Customer</TableHead><TableHead className="py-2 pr-3">For</TableHead><TableHead className="py-2 pr-3">Amount</TableHead><TableHead className="py-2 pr-3">Wallet and reference</TableHead><TableHead className="py-2">{status === "submitted" ? "Action" : "Checked"}</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {results.map((row) => (
                <TableRow key={row._id} className="border-t border-line align-top">
                  <TableCell className="py-3 pr-3 whitespace-nowrap">{manilaDateTime(row.submittedAt)}</TableCell>
                  <TableCell className="py-3 pr-3">{row.customer?.name ?? "Deleted account"}{row.customer?.phone ? <span className="block text-xs text-muted">{row.customer.phone}</span> : null}</TableCell>
                  <TableCell className="py-3 pr-3">{row.what}</TableCell>
                  <TableCell className="py-3 pr-3 font-bold tabular-nums">{pesoExact(row.amount)}</TableCell>
                  <TableCell className="py-3 pr-3">
                    <Pill tone={row.method === "gcash" ? "primary" : "success"}>{row.methodName}</Pill>
                    <span className="ml-2 font-mono font-semibold">{row.reference}</span>
                    {row.proofUrl ? <a href={row.proofUrl} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold text-primary underline">View screenshot</a> : null}
                  </TableCell>
                  <TableCell className="py-3">
                    {status === "submitted" ? (
                      rejecting?.id === row._id ? (
                        <form className="grid gap-2" onSubmit={(e) => {
                          e.preventDefault();
                          void run(async () => { await (rejecting.how === "reject" ? reject : sendBack)({ paymentId: row._id, reason }); setRejecting(null); setReason(""); });
                        }}>
                          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason the customer sees" aria-label="Reason" />
                          <div className="flex gap-2">
                            <Button type="submit" variant="destructive" disabled={pending || reason.trim().length < 3}>{rejecting.how === "reject" ? "Reject" : "Send back"}</Button>
                            <Button type="button" variant="outline" onClick={() => setRejecting(null)}>Back</Button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" disabled={pending} onClick={() => void run(() => confirm({ paymentId: row._id }))}>Confirm</Button>
                          <Button type="button" variant="outline" disabled={pending} onClick={() => { setRejecting({ id: row._id, how: "reject" }); setReason(""); }}>Reject</Button>
                          <Button type="button" variant="outline" disabled={pending} onClick={() => { setRejecting({ id: row._id, how: "return" }); setReason(""); }}>Send back</Button>
                        </div>
                      )
                    ) : (
                      <span className="text-xs text-muted">
                        {row.reviewer ?? "Admin"}{row.reviewedAt ? `, ${manilaDateTime(row.reviewedAt)}` : ""}
                        {row.reason ? <span className="block text-ink">{row.reason}</span> : null}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
      {pageStatus === "CanLoadMore" ? <Button type="button" variant="outline" className="mt-4" onClick={() => loadMore(25)}>Load more</Button> : null}
    </Section>
  );
}

/** Super Admin: the GCash and Maya QR codes customers pay to. */
export function QrAccountsPanel() {
  const profile = useQuery(api.me.profile, {});
  if (profile?.activeRole !== "super_admin") return null;
  return <QrAccounts />;
}

function QrAccounts() {
  const accounts = useQuery(api.manualPayments.accounts, {});
  if (!accounts) return null;
  return (
    <Section variant="admin" title="Kadao QR codes">
      <p className="mb-4 text-sm text-muted">Customers scan these at checkout and pay Kadao directly. Only the Super Admin changes them; every change is in the activity log.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {accounts.map((a) => <QrAccountCard key={a.method} method={a.method} name={a.name} account={a.account} />)}
      </div>
    </Section>
  );
}

const MAX_QR = 5 * 1024 * 1024;

function QrAccountCard({ method, name, account }: {
  method: "gcash" | "maya"; name: string; account: { accountName: string; accountNumber: string; qrUrl: string | null } | null;
}) {
  const uploadMedia = useConvexAction(api.media.upload);
  const save = useMutation(api.manualPayments.setAccount);
  const remove = useMutation(api.manualPayments.removeAccount);
  const { error, pending, run } = useAction();
  const [accountName, setAccountName] = useState(account?.accountName ?? "");
  const [accountNumber, setAccountNumber] = useState(account?.accountNumber ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [saved, setSaved] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function send() {
    setSaved(false);
    let qrId: Id<"_storage"> | undefined;
    if (file) {
      if (!file.type.startsWith("image/") || file.size > MAX_QR) throw new UserFacingError("Choose an image of the QR code under 5 MB.");
      qrId = await uploadMedia({ purpose: "payment_qr", bytes: await file.arrayBuffer(), mime: file.type });
    }
    await save({ method, accountName, accountNumber, ...(qrId ? { qrId } : {}) });
    setFile(null);
    setSaved(true);
  }

  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="font-bold text-ink">{name}</p>
        <Pill tone={account ? "success" : "neutral"}>{account ? "Customers can pay" : "Not set up"}</Pill>
      </div>
      <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        {account?.qrUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a Convex storage URL
          <img src={account.qrUrl} alt={`${name} QR code`} width={128} height={128} className="size-32 rounded-xl border border-line object-contain p-1" />
        ) : <span className="flex size-32 items-center justify-center rounded-xl border border-dashed border-line text-muted"><QrCode size={36} aria-hidden /></span>}
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void run(send); }}>
          <label className="grid gap-1 text-sm font-semibold">Account name<Input value={accountName} onChange={(e) => setAccountName(e.target.value)} maxLength={80} /></label>
          <label className="grid gap-1 text-sm font-semibold">Mobile number<Input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} inputMode="tel" maxLength={20} placeholder="0917 123 4567" /></label>
          <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="inline-flex items-center gap-2" onClick={() => input.current?.click()}>
              <FileUp size={16} aria-hidden />{file ? file.name.slice(0, 24) : account ? "Replace QR image" : "Choose QR image"}
            </Button>
            <Button type="submit" disabled={pending || accountName.trim().length < 2 || accountNumber.trim().length < 7 || (!account && !file)}>{pending ? "Saving…" : "Save"}</Button>
            {account ? <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => remove({ method }))}>Turn off</Button> : null}
          </div>
        </form>
      </div>
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      {saved ? <p role="status" className="mt-3 text-sm font-semibold text-success">Saved.</p> : null}
    </div>
  );
}
