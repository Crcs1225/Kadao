"use client";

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

export type Tone = "primary" | "success" | "warning" | "danger" | "neutral";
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
