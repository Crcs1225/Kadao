"use client";

import { Alert as AlertBox, AlertDescription } from "./alert";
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

/** A status in Kadao's colors (shadcn/ui Badge). */
export function Pill({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return <Badge variant={tone} className="whitespace-normal">{children}</Badge>;
}

export { btn } from "./button-styles";

/**
 * Wide tables scroll sideways inside their card on small screens instead of crushing their
 * columns or pushing the page wider than the phone. Give the table a `min-w-*`.
 */
export function TableScroll({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative -mx-4 overflow-x-auto px-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:-mx-5 sm:px-5">
      {children}
    </div>
  );
}

/** The look of a shadcn/ui Input, for the few fields that are not one (file pickers, date inputs styled by the browser). */
export const field = "min-h-11 w-full rounded-input border border-line bg-white px-3 text-sm outline-none focus-visible:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-primary/20 md:min-h-10";

/** An error message (shadcn/ui Alert). */
export function Alert({ children }: { children: React.ReactNode }) {
  return (
    <AlertBox variant="destructive" className="rounded-input px-3 py-3">
      <AlertDescription>{children}</AlertDescription>
    </AlertBox>
  );
}

export function PageHeader({ title, summary, actions }: { title: string; summary: string; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
        <p className="text-sm text-muted">{summary}</p>
      </div>
      {actions}
    </header>
  );
}
