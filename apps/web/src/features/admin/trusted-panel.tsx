"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { addDays, dayText, EXTRA_PAPER_LABEL, EXTRA_PAPERS, type ExtraPaper, type TrustedKind } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, btn, Pill, Section } from "@/components/ui/console-ui";
import { Input } from "@/components/ui/input";
import { TrustedBadge } from "@/components/ui/trusted-badge";
import { manilaDateTime, manilaToday } from "@/lib/format";

import { useAction } from "./use-action";

const KIND_LABEL: Record<TrustedKind, string> = { resort: "Stay", restaurant: "Restaurant", guide: "Guide", driver: "Driver or boat" };

/**
 * G-08 Kadao Trusted: check the extra papers partners sent, record papers seen in person (drivers and boats show
 * theirs), and see who is Trusted. Trusted = Verified + 2 accepted papers not expired.
 */
export function TrustedPanel() {
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted">Kadao Trusted is Verified plus 2 extra papers you accepted that are still valid. Trusted partners get the gold badge, come first in lists and appear in &ldquo;Recommended by Kadao&rdquo;. It ends on its own when fewer than 2 are valid; owners are reminded 30, 7 and 1 days before.</p>
      <PaperQueue />
      <RecordPaper />
      <TrustedList />
    </div>
  );
}

function PaperQueue() {
  const rows = useQuery(api.trust.queue, {});
  const decide = useMutation(api.trust.decide);
  const { error, pending, run } = useAction();
  const [rejecting, setRejecting] = useState<Id<"partnerPapers"> | null>(null);
  const [note, setNote] = useState("");
  return (
    <Section variant="admin" title="Papers to check">
      {error ? <Alert>{error}</Alert> : null}
      {rows === undefined ? <p className="text-sm text-muted">Loading…</p> : rows.length === 0 ? <p className="text-sm text-muted">No papers waiting.</p> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r._id} className="space-y-2 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-52 flex-1">
                  <b>{r.name}</b> <Pill>{KIND_LABEL[r.kind]}</Pill>
                  <span className="block text-xs text-muted">{r.label} · sent {manilaDateTime(r.sentAt)} · expires {dayText(r.expiresOn, true)}</span>
                </span>
                {r.fileUrl ? <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className={btn.outline}>Open file</a> : <span className="text-xs text-danger">File missing</span>}
                <Button type="button" variant="soft" disabled={pending} onClick={() => void run(() => decide({ paperId: r._id, accept: true }))}>Accept, valid until {dayText(r.expiresOn, true)}</Button>
                <Button type="button" variant="outline" disabled={pending} onClick={() => { setRejecting(r._id); setNote(""); }}>Reject</Button>
              </div>
              {rejecting === r._id ? (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="block min-w-64 flex-1 text-xs font-semibold">What is wrong (the partner sees this)
                    <Input className="mt-1" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The name on the paper is another business." />
                  </label>
                  <Button type="button" variant="destructive" disabled={pending || note.trim().length < 3}
                    onClick={() => void run(async () => { await decide({ paperId: r._id, accept: false, note }); setRejecting(null); })}>Reject</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function RecordPaper() {
  const record = useMutation(api.trust.record);
  const { error, pending, run } = useAction();
  const [kind, setKind] = useState<TrustedKind>("driver");
  const [listingId, setListingId] = useState("");
  const [paper, setPaper] = useState<ExtraPaper | "">("");
  const [expiresOn, setExpiresOn] = useState("");
  const [saved, setSaved] = useState("");
  const partners = useQuery(api.trust.partners, { kind });
  const today = manilaToday();
  return (
    <Section variant="admin" title="Record a paper seen in person">
      <p className="mb-3 text-sm text-muted">For drivers and boat operators, or a partner who showed you the paper. No file is kept.</p>
      {error ? <Alert>{error}</Alert> : null}
      {saved ? <p role="status" className="mb-2 text-sm text-success">{saved}</p> : null}
      <div className="flex flex-wrap items-end gap-2">
        <Select value={kind} onValueChange={(v) => { setKind(v as TrustedKind); setListingId(""); setPaper(""); }}><SelectTrigger aria-label="Partner type"><SelectValue /></SelectTrigger><SelectContent>
          {(Object.keys(KIND_LABEL) as TrustedKind[]).map((k) => <SelectItem key={k} value={k}>{KIND_LABEL[k]}</SelectItem>)}
        </SelectContent></Select>
        <Select value={listingId} onValueChange={(v) => setListingId(v)}><SelectTrigger aria-label="Partner"><SelectValue placeholder={partners === undefined ? "Loading…" : partners.length ? "Choose a partner" : "No partners yet"} /></SelectTrigger><SelectContent>
          {(partners ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
        </SelectContent></Select>
        <Select value={paper} onValueChange={(v) => setPaper(v as ExtraPaper | "")}><SelectTrigger aria-label="Paper"><SelectValue placeholder="Choose a paper" /></SelectTrigger><SelectContent>
          {EXTRA_PAPERS[kind].map((p) => <SelectItem key={p} value={p}>{EXTRA_PAPER_LABEL[p]}</SelectItem>)}
        </SelectContent></Select>
        <DatePicker aria-label="Expires on" min={today} max={addDays(today, 5 * 365)} value={expiresOn} onChange={(day) => setExpiresOn(day)} wrapperClassName="w-auto" />
        <Button type="button" disabled={pending || !listingId || !paper || !expiresOn} onClick={() => void run(async () => {
          await record({ kind, listingId, paper: paper as ExtraPaper, expiresOn });
          setSaved(`${EXTRA_PAPER_LABEL[paper as ExtraPaper]} recorded.`);
          setPaper("");
          setExpiresOn("");
        })}>Record</Button>
      </div>
    </Section>
  );
}

function TrustedList() {
  const rows = useQuery(api.trust.approved, {});
  const remove = useMutation(api.trust.adminRemove);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const today = manilaToday();
  return (
    <Section variant="admin" title="Accepted papers">
      {error ? <Alert>{error}</Alert> : null}
      {rows === undefined ? <p className="text-sm text-muted">Loading…</p> : rows.length === 0 ? <p className="text-sm text-muted">No accepted papers yet.</p> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.listingId} className="py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>{r.name}</b> <Pill>{KIND_LABEL[r.kind]}</Pill>
                {r.trusted ? <TrustedBadge /> : <span className="text-xs text-muted">{r.verified ? "Verified, not Trusted yet" : "Not Verified: Trusted needs Verified first"}</span>}
              </div>
              <ul className="mt-1 space-y-1">
                {r.papers.map((p) => (
                  <li key={p._id} className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className={p.expiresOn < today ? "text-danger" : ""}>{p.label} · {p.expiresOn < today ? "expired" : "until"} {dayText(p.expiresOn, true)}{p.recorded ? " · seen in person" : ""}</span>
                    <Button type="button" variant="link" size="sm" className="min-h-0 px-0 text-xs underline" disabled={pending} onClick={() => void (async () => {
                      if (await confirm({ title: `Remove ${p.label} of ${r.name}?`, body: "It stops counting toward Kadao Trusted.", confirmLabel: "Remove", danger: true })) await run(() => remove({ paperId: p._id }));
                    })()}>Remove</Button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
