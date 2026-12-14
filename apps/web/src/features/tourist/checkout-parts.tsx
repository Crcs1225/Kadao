"use client";

import { BedDouble, Car, Check, Lock, Map as MapIcon, Repeat2, UserCheck, UtensilsCrossed, Wallet } from "lucide-react";
import Link from "next/link";
import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import type { ReactNode } from "react";

import { pesoExact } from "@/lib/format";

import { QrPay, useQrAccounts, type QrSubject } from "./qr-pay";
import { ErrorNote } from "./tourist-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TENANT } from "@/lib/tenant";

/**
 * Shared checkout screens. Every booking type uses the same steps, payment methods and pay panel;
 * only the summary and what is paid now vs later differ:
 * - ride (one-way or two-way): booking fee(s) online, fare in cash to each driver;
 * - tour: service fee online, tour price in cash to the driver;
 * - stay (resort, hotel, transient): deposit + Kadao fee online, the rest at check-in;
 * - restaurant: the whole order + Kadao fee online (split: meal to the restaurant, fee to Kadao).
 */

export type CheckoutType =
  | { kind: "ride"; twoWay: boolean }
  | { kind: "tour" }
  | { kind: "stay"; place: "resort" | "hotel" | "transient" }
  | { kind: "restaurant" }
  | { kind: "guide" };

export type PayMethod = "gcash" | "maya" | "card";

const PLACE = { resort: "Resort", hotel: "Hotel", transient: "Transient" } as const;

export function TypeBadge({ type }: { type: CheckoutType }) {
  const [Icon, label] =
    type.kind === "ride" ? [type.twoWay ? Repeat2 : Car, type.twoWay ? "Two-way ride" : "One-way ride"]
    : type.kind === "tour" ? [MapIcon, "Tour"]
    : type.kind === "stay" ? [BedDouble, `${PLACE[type.place]} stay`]
    : type.kind === "guide" ? [UserCheck, "Local guide"]
    : [UtensilsCrossed, "Restaurant pre-order"];
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-sm font-bold text-primary">
      <Icon size={16} aria-hidden /> {label}
    </span>
  );
}

export function CheckoutSteps({ first }: { first: string }) {
  return (
    <ol aria-label="Booking progress" className="mb-6 flex flex-wrap gap-3 text-sm font-bold text-muted">
      <li className="rounded-full bg-white px-4 py-2">1. {first}</li>
      <li aria-current="step" className="rounded-full bg-primary px-4 py-2 text-white">2. Payment</li>
    </ol>
  );
}

const METHODS: { value: PayMethod; name: string; tint: string }[] = [
  { value: "gcash", name: "GCash", tint: "bg-primary" },
  { value: "maya", name: "Maya", tint: "bg-success" },
  { value: "card", name: "Card", tint: "bg-ink" },
];

export function PayMethods({ value, onChange, disabled, allowCard = true, label }: {
  value: PayMethod;
  onChange: (m: PayMethod) => void;
  disabled?: boolean;
  allowCard?: boolean;
  label: string;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">{label}</legend>
      <div className={`grid gap-3 ${allowCard ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {METHODS.filter((m) => allowCard || m.value !== "card").map((m) => (
          <label key={m.value} className={`flex min-h-20 cursor-pointer items-center gap-3 rounded-3xl border bg-white px-4 focus-within:ring-2 focus-within:ring-primary ${value === m.value ? "border-primary ring-2 ring-primary/20" : "border-line"}`}>
            <input type="radio" name="method" value={m.value} checked={value === m.value} onChange={() => onChange(m.value)} className="sr-only" />
            <span className={`flex size-10 items-center justify-center rounded-xl font-extrabold text-white ${m.tint}`}>{m.name[0]}</span>
            <span className="flex-1">
              <span className="block font-bold text-ink">{m.name}</span>
              <span className="block text-xs text-muted">Demo</span>
            </span>
            {value === m.value ? <span className="flex size-6 items-center justify-center rounded-full bg-primary text-white"><Check size={14} aria-hidden /></span> : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Kadao credit is always used first, before the chosen method. Say so, with the amounts, so the
 * customer is never surprised that their wallet went down. `what` names what credit can pay
 * when it cannot pay everything (e.g. "Kadao's booking fee").
 */
export function creditNote(balance: number, applied: number, what?: string): string | null {
  if (balance <= 0) return null;
  const left = balance - applied;
  return `Your Kadao credit is used first: ${pesoExact(applied)} of your ${pesoExact(balance)} goes to ${what ?? "this payment"}${left > 0 ? `, ${pesoExact(left)} stays in your wallet` : ", so your wallet goes to ₱0.00"}.`;
}

export function useDemoPaymentsAvailable() {
  return useQuery(api.catalog.launchStatus, { tenantSlug: TENANT })?.demoPaymentsAvailable === true;
}

/** One line of the "what you pay" box. */
export type PayLine = { label: string; amount: number; hint?: string; tone?: "credit" | "later" };

export function PayPanel({ title = "Payment", methods, lines, dueNow, later, error, paying, payLabel, onPay, onFail, backHref, backLabel, note, accept, qr }: {
  title?: string;
  methods: ReactNode;
  lines: PayLine[];
  dueNow: number;
  /** Paid outside Kadao (cash fare, rest of the stay at check-in). */
  later?: { label: string; amount: number } | null;
  error: string | null;
  paying: boolean;
  payLabel: string;
  onPay: () => void;
  onFail?: () => void;
  backHref: string;
  backLabel: string;
  note?: ReactNode;
  /** Rules the customer must accept before paying (shown as a checkbox). */
  accept?: { label: ReactNode; checked: boolean; onChange: (checked: boolean) => void };
  /** What this checkout pays for: lets the customer pay by Kadao's QR when no gateway is connected. */
  qr?: QrSubject;
}) {
  const demoPaymentsAvailable = useDemoPaymentsAvailable();
  const qrAccounts = useQrAccounts();
  // Kadao's own QR codes take precedence once the Super Admin has set them up (also on the demo).
  const qrMode = qr !== undefined && dueNow > 0 && (qrAccounts?.length ?? 0) > 0;
  const paymentUnavailable = dueNow > 0 && !demoPaymentsAvailable && !qrMode;
  return (
    <section className="min-w-0 space-y-6 rounded-[2.5rem] border border-line bg-white p-5 shadow-soft sm:p-8">
      <h2 className="text-2xl font-extrabold text-ink">{title}</h2>
      {dueNow > 0 && demoPaymentsAvailable && !qrMode ? methods : null}
      <dl className="space-y-2 rounded-3xl bg-cream p-5 text-sm">
        {lines.map((l) => (
          <div key={l.label} className="flex items-start justify-between gap-4">
            <dt className={l.tone === "later" ? "text-muted" : "text-ink"}>
              {l.label}
              {l.hint ? <span className="block text-xs text-muted">{l.hint}</span> : null}
            </dt>
            <dd className={`font-semibold tabular-nums ${l.tone === "credit" ? "text-success" : l.tone === "later" ? "text-muted" : "text-ink"}`}>
              {l.tone === "credit" ? "−" : ""}{pesoExact(l.amount)}
            </dd>
          </div>
        ))}
      </dl>
      {note && !paymentUnavailable && !qrMode ? <div className="flex items-start gap-2 text-sm text-muted"><Wallet size={18} className="mt-0.5 shrink-0" aria-hidden />{note}</div> : null}
      <div className="space-y-1 border-t border-line pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-muted">Pay online now</span>
          <strong className="text-3xl tabular-nums text-ink">{pesoExact(dueNow)}</strong>
        </div>
        {later && later.amount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
            <span>{later.label}</span><span className="font-semibold tabular-nums">{pesoExact(later.amount)}</span>
          </div>
        ) : null}
      </div>
      {accept ? (
        <label className="flex items-start gap-3 rounded-2xl border border-line p-4 text-sm text-ink">
          <Checkbox className="mt-0.5 shrink-0" checked={accept.checked} onCheckedChange={(checked) => accept.onChange(checked === true)} />
          <span>{accept.label}</span>
        </label>
      ) : null}
      {qrMode && qr ? (
        accept && !accept.checked ? <p className="text-sm text-muted">Accept the rules above to see how to pay.</p> : <QrPay subject={qr} amount={dueNow} />
      ) : (
        <>
          {paymentUnavailable ? <ErrorNote>Online payments are currently unavailable.</ErrorNote> : error ? <ErrorNote>{error}</ErrorNote> : null}
          <div className="flex flex-col items-center gap-3">
            <Button type="button" disabled={paymentUnavailable || paying || (accept !== undefined && !accept.checked)} onClick={onPay} size="lg" className="w-full">
              <Lock size={16} aria-hidden /> {paymentUnavailable ? "Payment unavailable" : paying ? "Paying…" : dueNow === 0 ? "Confirm with credit" : payLabel}
            </Button>
            {onFail && dueNow > 0 && demoPaymentsAvailable ? <Button type="button" disabled={paying || (accept !== undefined && !accept.checked)} onClick={onFail} variant="link" className="min-h-9 px-0 text-xs font-normal text-faint hover:text-muted">Demo: simulate a failed payment</Button> : null}
          </div>
        </>
      )}
      <div className="flex justify-center">
        <Link href={backHref} className="py-2 text-sm font-bold text-danger">{backLabel}</Link>
      </div>
    </section>
  );
}

/** Left-hand summary card shared by every checkout. */
export function SummaryCard({ title, type, children }: { title: string; type: CheckoutType; children: ReactNode }) {
  return (
    <section className="rounded-[2rem] border border-white/60 bg-white/80 p-6 shadow-soft">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-extrabold text-ink">{title}</h2>
        <TypeBadge type={type} />
      </div>
      {children}
    </section>
  );
}
