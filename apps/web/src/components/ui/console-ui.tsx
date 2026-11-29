"use client";

import { Badge } from "./badge";
import { Card, CardHeader } from "./card";

export function Section({ title, count, action, children, variant }: { title: string; count?: number; action?: React.ReactNode; children: React.ReactNode; variant?: "admin" }) {
  return (
    <Card as="section" className={variant === "admin" ? "rounded-[2.5rem] p-5 sm:p-8" : "p-4 sm:p-5"}>
      <CardHeader className={variant === "admin" ? "mb-5" : "mb-3"}>
        <h2 className={variant === "admin" ? "text-lg font-bold text-ink" : "font-bold text-ink"}>{title}</h2>
        {count !== undefined ? <span className="rounded-full bg-cream px-2 text-xs text-muted">{count}</span> : null}
        {action ? <div className="ml-auto">{action}</div> : null}
      </CardHeader>
      {children}
    </Card>
  );
}

export type Tone = "primary" | "success" | "warning" | "danger" | "neutral";
const TONE: Record<Tone, string> = {
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-cream text-muted",
};

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return <Badge className={TONE[tone]}>{children}</Badge>;
}

/** Phones get 44 px tap targets; from `md` the compact desktop size. */
const TAP = "min-h-11 md:min-h-0";

export const btn = {
  primary: `${TAP} rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primary/85 disabled:opacity-50 disabled:hover:bg-primary`,
  outline: `${TAP} rounded-input border border-line px-3 py-1.5 text-sm font-semibold text-ink disabled:opacity-50`,
  danger: `${TAP} rounded-input bg-danger px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50`,
  soft: `${TAP} rounded-input bg-primary-soft px-3 py-1.5 text-sm font-semibold text-primary disabled:opacity-50`,
};

/**
 * Wide tables scroll sideways inside their card on small screens instead of crushing their
 * columns or pushing the page wider than the phone. Give the table a `min-w-*`.
 */
export function TableScroll({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="-mx-4 overflow-x-auto px-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:-mx-5 sm:px-5">
      {children}
    </div>
  );
}

export const field = "h-10 w-full rounded-input border border-line bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-primary/20";

export function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-input bg-danger-soft p-3 text-sm text-danger">
      {children}
    </p>
  );
}

export function PageHeader({ title, summary }: { title: string; summary: string }) {
  return (
    <header>
      <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
      <p className="text-sm text-muted">{summary}</p>
    </header>
  );
}
