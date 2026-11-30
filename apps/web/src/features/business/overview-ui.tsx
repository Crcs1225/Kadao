import { CheckCircle2, Circle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { dashboardCard } from "@/components/ui/dashboard";
import { peso } from "@/lib/format";

/** Shared parts of the restaurant and resort overview pages. */

type Takings = { held: number; released: number; refunds: number; byDay: { date: string; count: number; amount: number }[] };

const dayLabel = (date: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** The business's share of online payments: held until served or completed, and released. Kadao's fee is not included. */
/** `done` names one finished sale ("order served", "stay completed"); the chart shows what was earned each day. */
export function TakingsCard({ takings, done, heldHint }: { takings: Takings; done: [one: string, many: string]; heldHint: string }) {
  const max = Math.max(1, ...takings.byDay.map((d) => d.amount));
  const week = takings.byDay.reduce((n, d) => n + d.amount, 0);
  return (
    <section aria-labelledby="takings-title" className={`${dashboardCard} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="takings-title" className="text-lg font-bold text-ink">Online payments</h2>
        <span className="text-sm text-muted">Earned in 7 days: <b className="text-ink">{peso(week)}</b></span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-success-soft p-3">
          <p className="text-xs font-semibold text-success">Earned</p>
          <p className="text-xl font-bold tabular-nums text-ink">{peso(takings.released)}</p>
        </div>
        <div className="rounded-2xl bg-primary-soft p-3">
          <p className="text-xs font-semibold text-primary">Held for now</p>
          <p className="text-xl font-bold tabular-nums text-ink">{peso(takings.held)}</p>
          <p className="text-xs text-muted">{heldHint}</p>
        </div>
      </div>
      <ol aria-label="Earned each day" className="mt-5 flex h-36 items-end gap-2">
        {takings.byDay.map((d) => (
          <li key={d.date} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10px] font-semibold tabular-nums text-muted opacity-0 transition group-hover:opacity-100">{d.count ? peso(d.amount) : ""}</span>
            <span
              title={`${d.date}: ${d.count} ${done[d.count === 1 ? 0 : 1]}, ${peso(d.amount)}`}
              className={`w-full rounded-t-lg transition-all duration-500 ${d.amount ? "bg-primary group-hover:bg-primary/80" : "bg-line"}`}
              style={{ height: `${Math.max(4, (d.amount / max) * 100)}%` }}
            />
            <span className="text-xs text-muted">{dayLabel(d.date)}</span>
            <span className="sr-only">{d.count} {done[d.count === 1 ? 0 : 1]}, {peso(d.amount)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-muted">
        Your share only; Kadao&apos;s booking fee is separate. {takings.refunds ? `${takings.refunds} refunded to guests. ` : ""}Payouts to your GCash, Maya or bank start when the payment gateway is connected.
      </p>
    </section>
  );
}

/** What is left to set up, with a progress bar. Hidden once everything is done. */
export function SetupChecklist({ items, links }: { items: { key: string; label: string; done: boolean }[]; links: Record<string, string> }) {
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;
  return (
    <section aria-labelledby="setup-title" className={`${dashboardCard} p-5 sm:p-6`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="setup-title" className="text-lg font-bold text-ink">Finish setting up</h2>
        <span className="text-sm font-semibold text-primary">{done} of {items.length}</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-primary-soft" aria-hidden>
        <div className="h-full rounded-full bg-linear-to-r from-primary to-accent transition-all duration-700" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      <ul className="mt-4 space-y-1">
        {items.map((i) => (
          <li key={i.key}>
            <Link href={links[i.key] ?? "#"} className="flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm hover:bg-cream">
              {i.done ? <CheckCircle2 size={18} className="shrink-0 text-success" aria-hidden /> : <Circle size={18} className="shrink-0 text-faint" aria-hidden />}
              <span className={i.done ? "text-muted line-through" : "font-semibold text-ink"}>{i.label}</span>
              <span className="sr-only">{i.done ? "(done)" : "(to do)"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A card listing things that need the owner, with a link to the full page. */
export function ListCard({ title, href, linkLabel, empty, children }: { title: string; href: string; linkLabel: string; empty: string | null; children: ReactNode }) {
  return (
    <section className={`${dashboardCard} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        <Link href={href} className="text-sm font-semibold text-primary hover:underline">{linkLabel}</Link>
      </div>
      {empty ? <p className="mt-3 text-sm text-muted">{empty}</p> : <ul className="mt-3 divide-y divide-line">{children}</ul>}
    </section>
  );
}

/** A metric tile that links to where the owner acts on it. */
export function MetricLink({ href, label, value, hint, icon, tone, urgent = false }: { href: string; label: string; value: ReactNode; hint?: string; icon: ReactNode; tone: string; urgent?: boolean }) {
  return (
    <Link href={href} className={`${dashboardCard} group block p-5 transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary`}>
      <span className="flex items-start justify-between">
        <span className={`relative grid size-10 place-items-center rounded-xl ${tone}`}>
          {icon}
          {urgent ? <span className="absolute -right-1 -top-1 flex size-3"><span className="absolute inline-flex size-full animate-ping rounded-full bg-danger/60" /><span className="relative inline-flex size-3 rounded-full bg-danger" /></span> : null}
        </span>
        <span aria-hidden className="text-faint transition group-hover:translate-x-0.5 group-hover:text-primary">→</span>
      </span>
      <span className="mt-4 block text-sm font-medium text-muted">{label}</span>
      <span className="mt-1 block text-3xl font-bold tabular-nums text-ink">{value}</span>
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </Link>
  );
}
