"use client";

import { api } from "@kadao/backend/api";
import { PARTNER_FORMS } from "@kadao/core";
import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { FileText, Phone } from "lucide-react";
import { useState } from "react";

import { Alert, Pill } from "@/components/ui/console-ui";
import { manilaDateTime } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Choice, Choices } from "@/components/ui/choices";

type Application = FunctionReturnType<typeof api.partners.page>["page"][number];
type Status = "submitted" | "approved" | "rejected";
const TABS: { id: Status; label: string }[] = [{ id: "submitted", label: "To check" }, { id: "approved", label: "Approved" }, { id: "rejected", label: "Declined" }];

/** People who applied to be a driver, guide, resort or restaurant: their answers, papers and the decision. */
export function ApplicationsPanel() {
  const [tab, setTab] = useState<Status>("submitted");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.partners.page, { status: tab }, { initialNumItems: 10 });
  const [answer, setAnswer] = useState<{ row: Application; approve: boolean } | null>(null);
  return (
    <div className="space-y-5">
      <Choices value={String(tab)} aria-label="Show applications" className="flex flex-wrap gap-2">
        {TABS.map((t) => <Choice key={t.id} value={String(t.id)} onClick={() => setTab(t.id)}>{t.label}</Choice>)}
      </Choices>
      {!rows.length ? <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">{status === "LoadingFirstPage" ? "Loading applications…" : tab === "submitted" ? "Nothing to check." : "None yet."}</p> : null}
      <ul className="space-y-4">{rows.map((a) => <ApplicationCard key={a._id} a={a} onAnswer={(approve) => setAnswer({ row: a, approve })} />)}</ul>
      <AdminLoadMore status={status} loadMore={loadMore} label="applications" />
      {answer ? <DecideDialog {...answer} onClose={() => setAnswer(null)} /> : null}
    </div>
  );
}

function ApplicationCard({ a, onAnswer }: { a: Application; onAnswer: (approve: boolean) => void }) {
  const form = PARTNER_FORMS[a.kind];
  return (
    <li className="rounded-[2rem] border border-line bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        {a.applicant.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.applicant.photoUrl} alt={a.applicant.name} className="size-16 rounded-full object-cover" />
        ) : <span className="grid size-16 place-items-center rounded-full bg-accent/40 text-xl font-bold text-on-accent" aria-hidden>{a.applicant.name.slice(0, 1)}</span>}
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-lg font-bold text-ink">{a.applicant.name} <Pill tone="primary">{form.title}</Pill></p>
          <p className="break-all text-sm text-muted">{a.applicant.username} · {a.byStaff ? "made by staff" : "sent"} {manilaDateTime(a.at)}</p>
          {a.applicant.phone ? <a href={`tel:${a.applicant.phone}`} className="mt-1 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-primary"><Phone size={14} aria-hidden />{a.applicant.phone}</a> : null}
        </div>
        {a.status !== "submitted" ? <p className="text-sm text-muted">{a.decidedBy ?? "Staff"}{a.decidedAt ? `, ${manilaDateTime(a.decidedAt)}` : ""}</p>
          : a.own ? <p className="text-sm text-muted">Yours: another admin decides.</p> : (
            <div className="flex gap-2">
              <Button type="button" onClick={() => onAnswer(true)}>Approve</Button>
              <Button type="button" variant="outline" onClick={() => onAnswer(false)}>Decline</Button>
            </div>
          )}
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-2">
        {form.fields.filter((f) => a.values[f.key]).map((f) => (
          <div key={f.key} className={f.type === "long" ? "sm:col-span-2" : undefined}>
            <dt className="text-xs font-semibold text-muted">{f.label}</dt>
            <dd className="break-words text-ink">{f.choices?.find((c) => c.value === a.values[f.key])?.label ?? a.values[f.key]}</dd>
          </div>
        ))}
      </dl>
      {a.files.length ? (
        <ul className="mt-4 flex flex-wrap gap-3">
          {a.files.map((f) => f.url ? (
            <li key={f.key}>
              <a href={f.url} target="_blank" rel="noopener noreferrer" className="block w-40 overflow-hidden rounded-2xl border border-line text-xs font-semibold text-ink hover:border-primary">
                {f.pdf ? <span className="grid h-28 place-items-center bg-cream"><FileText size={32} className="text-muted" aria-hidden /></span>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={f.url} alt="" loading="lazy" className="h-28 w-full object-cover" />}
                <span className="block p-2">{form.files.find((x) => x.key === f.key)?.label ?? f.key} (open)</span>
              </a>
            </li>
          ) : null)}
        </ul>
      ) : null}
      {a.note ? <p className="mt-4 rounded-2xl bg-cream p-3 text-sm"><b>Reason given:</b> {a.note}</p> : null}
    </li>
  );
}

const APPROVE_NOTE = {
  driver: "They can go online and get rides at once.",
  guide: "Tourists can request them on the days they open.",
  resort: "The place is listed, and the permit goes on file if they sent it with a date. If Kadao already lists this place for free, the owner takes over that listing. The owner adds rooms and photos.",
  restaurant: "The restaurant is listed, and the permit goes on file if they sent it with a date. If Kadao already lists it for free, the owner takes over that listing. It takes orders once the owner turns them on.",
} as const;

function DecideDialog({ row, approve, onClose }: { row: Application; approve: boolean; onClose: () => void }) {
  const decide = useMutation(api.partners.decide);
  const { error, pending, run } = useAction();
  const [note, setNote] = useState("");
  return (
    <AdminDialog title={`${approve ? "Approve" : "Decline"} ${row.applicant.name}`} pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => decide({ applicationId: row._id, approve, ...(approve ? {} : { note }) }))) onClose();
      }}>
        {approve ? <p className="text-sm text-muted">Check that the names, numbers and dates match the papers{PARTNER_FORMS[row.kind].needsPhoto ? ", and that the photo is the same person" : ""}. {APPROVE_NOTE[row.kind]}</p> : (
          <label className="block text-sm font-semibold">Reason (the applicant reads it)
            <Textarea className="mt-1 h-28 py-2" value={note} maxLength={500} autoFocus onChange={(e) => setNote(e.target.value)} placeholder="e.g. The photo of the license is blurred. Please send a clear one." />
          </label>
        )}
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={approve ? "default" : "destructive"} disabled={pending || (!approve && note.trim().length < 3)}>{pending ? "Saving…" : approve ? "Approve" : "Decline"}</Button>
        </div>
      </form>
    </AdminDialog>
  );
}
