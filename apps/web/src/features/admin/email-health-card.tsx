"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Alert, field, Pill } from "@/components/ui/console-ui";
import { manilaDateTime } from "@/lib/format";

import { useAction } from "./use-action";

const KIND = { invite: "Invites", code: "Codes", notice: "Notices", inquiry: "Inquiries", report: "Reports" } as const;

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-primary";
  return (
    <div>
      <p className="flex justify-between text-sm"><span className="font-semibold text-ink">{label}</span><span className="tabular-nums text-muted">{used} of {limit} ({pct}%)</span></p>
      <span aria-hidden className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} /></span>
    </div>
  );
}

const STATUS: Record<string, string> = { queued: "Waiting", sent: "Sent", delivery_delayed: "Delayed", delivered: "Arrived", bounced: "Did not arrive", complained: "Marked as spam", failed: "Failed" };

/**
 * Email budget and delivery (decided 2026-12-14): Resend's free plan allows 100 emails a day and 3,000 a month.
 * Kadao counts its own emails; invites and sign-in codes always go, the rest wait at the limit.
 */
export function EmailHealthCard({ canEdit }: { canEdit: boolean }) {
  const s = useQuery(api.emailHealth.status, {});
  const [editing, setEditing] = useState(false);
  if (s === undefined) return <Card className="p-5 sm:p-7"><p role="status" className="text-sm text-muted">Checking email…</p></Card>;
  const ready = s.problems.length === 0;
  return (
    <Card className="space-y-4 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Email</h2>
        <Pill tone={ready ? "success" : "warning"}>{ready ? "Working" : "To do"}</Pill>
      </div>
      {!ready ? <Alert>No email is sent yet. Ask your developer to set: {s.problems.join("; ")}.</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Meter label="Today" used={s.today.total} limit={s.budget.dailyLimit} />
        <Meter label="This month" used={s.month.total} limit={s.budget.monthlyLimit} />
        <Meter label="Customer inquiries today" used={s.today.kinds.inquiry} limit={s.budget.inquiryDaily} />
        <p className="text-sm text-muted">Today: {Object.entries(KIND).map(([k, label]) => `${label} ${s.today.kinds[k as keyof typeof KIND]}`).join(" · ")}</p>
      </div>
      <p className="text-sm text-muted">Last 7 days: {s.week.sent} sent{s.webhook ? null : ". Kadao cannot see yet if they arrived: ask your developer to turn on delivery reports"}{s.webhook ? <> · <span className={s.week.bounced ? "font-semibold text-danger" : ""}>{s.week.bounced} did not arrive or were marked spam</span> · {s.week.failed} failed</> : null}.</p>
      {s.recent.length ? (
        <Collapsible>
          <CollapsibleTrigger className="group flex min-h-11 items-center gap-1 text-sm font-semibold text-primary md:min-h-9">
            Latest {s.recent.length} emails <ChevronDown size={14} aria-hidden="true" className="transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent><ul className="mt-2 divide-y divide-line text-sm">
            {s.recent.map((e) => (
              <li key={e._id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                <span className="min-w-0"><span className="font-semibold text-ink">{e.subject}</span> <span className="text-muted">· {KIND[e.kind]} · {e.to}</span></span>
                <span className={e.bounced ? "font-semibold text-danger" : "text-muted"}>{STATUS[e.status] ?? e.status.replace("_", " ")} · {manilaDateTime(e.at)}</span>
              </li>
            ))}
          </ul></CollapsibleContent>
        </Collapsible>
      ) : <p className="text-sm text-muted">No emails sent in the last week.</p>}
      {canEdit ? (editing ? <BudgetForm budget={s.budget} onDone={() => setEditing(false)} /> : <Button type="button" variant="outline" onClick={() => setEditing(true)}>Change limits</Button>) : null}
    </Card>
  );
}

function BudgetForm({ budget, onDone }: { budget: { dailyLimit: number; monthlyLimit: number; inquiryDaily: number; perBusinessDaily: number }; onDone: () => void }) {
  const save = useMutation(api.emailHealth.setBudget);
  const { error, pending, run } = useAction();
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries(budget).map(([k, v]) => [k, String(v)])) as Record<keyof typeof budget, string>);
  const fields: [keyof typeof budget, string][] = [["dailyLimit", "Emails a day (your email plan)"], ["monthlyLimit", "Emails a month (your email plan)"], ["inquiryDaily", "Customer inquiries a day"], ["perBusinessDaily", "Customer inquiries a day to one business"]];
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      await save({ dailyLimit: Number(values.dailyLimit), monthlyLimit: Number(values.monthlyLimit), inquiryDaily: Number(values.inquiryDaily), perBusinessDaily: Number(values.perBusinessDaily) });
      onDone();
    }); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key, label]) => (
          <label key={key} className="text-sm font-semibold text-ink">{label}
            <Input className={`${field} mt-1`} inputMode="numeric" value={values[key]} onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value.replace(/\D/g, "") }))} />
          </label>
        ))}
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex gap-2"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save limits"}</Button><Button type="button" variant="outline" onClick={onDone}>Cancel</Button></div>
    </form>
  );
}
