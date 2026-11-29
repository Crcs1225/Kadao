"use client";

import { ConvexError } from "convex/values";

/** Tenant-local (Asia/Manila) date, YYYY-MM-DD. Queries take it as an argument (they cannot read the clock). */
export const manilaToday = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

export const peso = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const MESSAGES: Record<string, string> = {
  forbidden: "This account cannot do that.",
  cash_amount_changed: "The amount to collect changed (extra time was confirmed). Check it and confirm again.",
  invalid_status_change: "Only an applicant can be rejected. Suspend an active driver instead.",
  invalid_setting: "A value is out of range. Check the highlighted rules.",
  invalid_approval_ref: "Enter the approval reference (ordinance or resolution number).",
  effective_date_in_past: "The effective date cannot be in the past.",
  invalid_date: "Enter a valid date.",
  fare_table_approved: "Approved fare tables cannot be changed. Create a new draft.",
  unknown_destination: "One of the destinations is not in the catalog.",
  duplicate_destination: "A destination appears twice.",
  demo_reset_disabled: "Reset is only allowed on the demo deployment (DEMO_MODE=true).",
  already_answered: "This request was already answered.",
  pickup_needs_confirmed_booking: "Confirm the booking before requesting a pick-up.",
  pickup_already_requested: "A pick-up was already requested for this guest.",
  no_resort_listing: "This account has no resort listing yet.",
  resort_has_no_fare_zone: "This resort has no TODA fare zone set. Ask the admin.",
  invalid_message: "Write a reply (up to 1,000 characters).",
  request_not_found: "This request is no longer open.",
};

export function errorText(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "object" && e.data && "code" in e.data) {
    const data = e.data as { code: string; setting?: string; min?: number; max?: number };
    if (data.code === "fare_table_missing_destinations" && Array.isArray((e.data as { missing?: unknown }).missing)) {
      return `Every destination in the table in force needs a fare. Missing: ${((e.data as { missing: string[] }).missing).join(", ")}.`;
    }
    if (data.code === "invalid_setting" && data.setting) return `“${data.setting}” is out of range${data.min !== undefined ? ` (${data.min}–${data.max})` : ""}.`;
    return MESSAGES[data.code] ?? data.code;
  }
  if (e instanceof Error && !(e instanceof ConvexError) && e.message.startsWith("Enter ")) return e.message;
  return "Something went wrong. Try again.";
}

export function Section({ title, count, action, children }: { title: string; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-white p-5 shadow-soft">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="font-bold text-ink">{title}</h2>
        {count !== undefined ? <span className="rounded-full bg-cream px-2 text-xs text-muted">{count}</span> : null}
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

type Tone = "primary" | "success" | "warning" | "danger" | "neutral";
const TONE: Record<Tone, string> = {
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-cream text-muted",
};

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[tone]}`}>{children}</span>;
}

export const TIER_PILL = {
  verified: { label: "Verified", tone: "success" },
  pending: { label: "Permit pending", tone: "warning" },
  unverified: { label: "Unverified", tone: "neutral" },
} as const;

export const btn = {
  primary: "rounded-input bg-primary px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50",
  outline: "rounded-input border border-line px-3 py-1.5 text-sm font-semibold text-ink disabled:opacity-50",
  danger: "rounded-input bg-danger px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50",
  soft: "rounded-input bg-primary-soft px-3 py-1.5 text-sm font-semibold text-primary disabled:opacity-50",
};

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
