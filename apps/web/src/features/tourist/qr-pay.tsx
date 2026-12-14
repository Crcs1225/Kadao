"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, Clock, ImageUp, QrCode, XCircle } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { errorText, UserFacingError } from "@/lib/errors";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { ErrorNote } from "./tourist-ui";
import { Button } from "@/components/ui/button";

/** What a QR payment pays for (same shape as the backend's manualPaymentSubject). */
export type QrSubject =
  | { kind: "booking"; id: Id<"bookings"> }
  | { kind: "stay"; id: Id<"resortBookings"> }
  | { kind: "restaurantOrder"; id: Id<"restaurantOrders"> }
  | { kind: "event"; id: Id<"restaurantEvents"> }
  | { kind: "guide"; id: Id<"guideBookings"> };

const MAX_PROOF = 5 * 1024 * 1024;

/** The wallets Kadao takes QR payments on (undefined while loading, empty when not set up). */
export function useQrAccounts() {
  return useQuery(api.manualPayments.options, {});
}

/**
 * Pay by QR (decided 2026-12-07, until a gateway is connected): scan Kadao's GCash or Maya QR, pay the
 * amount shown, then send the wallet's reference number. An admin confirms it; the page updates by itself.
 */
export function QrPay({ subject, amount }: { subject: QrSubject; amount: number }) {
  const accounts = useQrAccounts();
  const latest = useQuery(api.manualPayments.forSubject, { subject });
  const [method, setMethod] = useState<"gcash" | "maya" | null>(null);
  const [review, setReview] = useState<{ id: string; key: string }>();

  if (!accounts?.length || latest === undefined) return null;
  if (latest?.status === "submitted") {
    return (
      <div role="status" className="rounded-3xl border border-warning/40 bg-warning/10 p-5 text-sm text-ink">
        <p className="flex items-center gap-2 font-bold"><Clock size={18} aria-hidden /> Waiting for Kadao to confirm your payment</p>
        <p className="mt-2">{pesoExact(latest.amount)} by {latest.method === "gcash" ? "GCash" : "Maya"}, reference <strong>{latest.reference}</strong>, sent {manilaDateTime(latest.submittedAt)}.</p>
        <p className="mt-2 text-muted">We check the wallet and confirm, usually within minutes during the day. Your booking is held while we check. This page updates by itself.</p>
      </div>
    );
  }

  const account = accounts.find((a) => a.method === method) ?? accounts[0]!;
  const reviewKey = JSON.stringify([subject.kind, subject.id, amount, account.method, account.version]);
  return <QrPaymentForm key={reviewKey} subject={subject} amount={amount} accounts={accounts} account={account}
    latest={latest} detailsChanged={review?.id === subject.id && review.key !== reviewKey}
    onReviewed={() => setReview({ id: subject.id, key: reviewKey })}
    onMethodChange={(next) => { setReview(undefined); setMethod(next); }} />;
}

type QrAccount = FunctionReturnType<typeof api.manualPayments.options>[number];

function QrPaymentForm({ subject, amount, accounts, account, latest, detailsChanged, onReviewed, onMethodChange }: {
  subject: QrSubject;
  amount: number;
  accounts: QrAccount[];
  account: QrAccount;
  latest: FunctionReturnType<typeof api.manualPayments.forSubject>;
  detailsChanged: boolean;
  onReviewed: () => void;
  onMethodChange: (method: QrAccount["method"]) => void;
}) {
  const submit = useMutation(api.manualPayments.submit);
  const uploadMedia = useConvexAction(api.media.upload);
  const [reviewed, setReviewed] = useState(false);
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const chosen = account.method;

  async function send() {
    if (sending) return;
    setError(null);
    setSending(true);
    try {
      let proofId: Id<"_storage"> | undefined;
      if (proof) {
        if (!proof.type.startsWith("image/") || proof.size > MAX_PROOF) throw new UserFacingError("Choose a screenshot (image) under 5 MB.");
        proofId = await uploadMedia({ purpose: "payment_proof", bytes: await proof.arrayBuffer(), mime: proof.type });
      }
      await submit({
        subject, method: chosen, reference, ...(proofId ? { proofId } : {}),
        expected: { amount, accountVersion: account.version },
      });
      setReference("");
      setProof(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      {latest?.status === "returned" ? (
        <div role="status" className="rounded-3xl border border-warning/40 bg-warning/10 p-4 text-sm text-ink">
          <p className="font-bold">Your last payment is being sent back</p>
          <p className="mt-1">{latest.reason}</p>
          <p className="mt-1 text-muted">We tell you when the {pesoExact(latest.amount)} is sent. See it in your Wallet. You can pay again here.</p>
        </div>
      ) : null}
      {latest?.status === "rejected" ? (
        <div role="alert" className="rounded-3xl border border-danger/30 bg-danger/5 p-4 text-sm text-ink">
          <p className="flex items-center gap-2 font-bold text-danger"><XCircle size={18} aria-hidden /> Your last payment was not confirmed</p>
          <p className="mt-1">{latest.reason}</p>
          <p className="mt-1 text-muted">Check the reference number and send it again. If money left your wallet, contact us through Help with a screenshot.</p>
        </div>
      ) : null}
      {accounts.length > 1 ? (
        <fieldset className="min-w-0" disabled={sending}>
          <legend className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">Pay with</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {accounts.map((a) => (
              <label key={a.method} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-3xl border bg-white px-4 focus-within:ring-2 focus-within:ring-primary ${chosen === a.method ? "border-primary ring-2 ring-primary/20" : "border-line"}`}>
                <input type="radio" name="qr-method" value={a.method} checked={chosen === a.method} onChange={() => onMethodChange(a.method)} className="sr-only" />
                <span className={`flex size-10 items-center justify-center rounded-xl font-extrabold text-white ${a.method === "gcash" ? "bg-primary" : "bg-success"}`}>{a.name[0]}</span>
                <span className="flex-1 font-bold text-ink">{a.name}</span>
                {chosen === a.method ? <span className="flex size-6 items-center justify-center rounded-full bg-primary text-white"><Check size={14} aria-hidden /></span> : null}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {detailsChanged ? <ErrorNote>Payment details changed. If you already paid, contact Kadao support before paying again.</ErrorNote> : null}
      {!reviewed ? (
        <QrConfirm title="Check the payment recipient"
          message={`Send ${pesoExact(amount)} to ${account.accountName} (${account.accountNumber}) through ${account.name}.`}
          confirmLabel="Show payment details" onConfirm={() => { setReviewed(true); onReviewed(); }}>
          <Button type="button" size="lg" className="w-full">Review QR payment</Button>
        </QrConfirm>
      ) : <>
      <div className="grid items-center gap-5 rounded-3xl bg-cream p-5 sm:grid-cols-[auto_minmax(0,1fr)]">
        {account.qrUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a Convex storage URL, not a static asset
          <img src={account.qrUrl} alt={`Kadao ${account.name} QR code`} width={176} height={176} className="mx-auto size-44 rounded-2xl bg-white object-contain p-2" />
        ) : (
          <span className="mx-auto flex size-44 items-center justify-center rounded-2xl bg-white text-muted"><QrCode size={48} aria-hidden /></span>
        )}
        <ol className="list-decimal space-y-2 pl-5 text-sm text-ink">
          <li>Open {account.name} and scan this QR, or send to <strong>{account.accountNumber}</strong> ({account.accountName}).</li>
          <li>Send exactly <strong className="text-lg">{pesoExact(amount)}</strong>.</li>
          <li>Copy the reference number from the receipt and enter it below.</li>
        </ol>
      </div>

      <label className="block text-sm font-semibold text-ink">
        {account.name} reference number
        <Input value={reference} onChange={(e) => setReference(e.target.value)} inputMode="text" autoComplete="off" maxLength={40} placeholder="e.g. 5012 345 678901"
          className="mt-1 h-12 w-full rounded-2xl border border-line bg-white px-4 text-base outline-none focus:ring-2 focus:ring-primary/20" />
      </label>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => { setProof(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        <Button type="button" variant="outline" className="min-h-10 gap-2 rounded-full px-4" onClick={() => fileInput.current?.click()}>
          <ImageUp size={16} aria-hidden /> {proof ? proof.name.slice(0, 28) : "Add a screenshot (optional)"}
        </Button>
        {proof ? <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline text-muted" onClick={() => setProof(null)}>Remove</Button> : null}
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <QrConfirm title="Submit payment for review?"
        message={`Confirm you sent ${pesoExact(amount)} to ${account.accountName} through ${account.name}. Kadao will check reference ${reference.trim()}.`}
        confirmLabel="Send for review" onConfirm={() => void send()}>
        <Button type="button" disabled={sending || reference.trim().length < 6} size="lg" className="w-full">
          {sending ? "Sending…" : `I paid ${pesoExact(amount)}: send for confirmation`}
        </Button>
      </QrConfirm>
      </>}
    </div>
  );
}

function QrConfirm({ title, message, confirmLabel, onConfirm, children }: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  children: ReactNode;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
