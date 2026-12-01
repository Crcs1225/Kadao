"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Section } from "@/components/ui/console-ui";
import { manilaDateTime } from "@/lib/format";

import { useAction } from "./use-action";

/** P1-13: business permits resort owners uploaded. Accept puts it on file until its expiry (verified). */
export function PermitQueue() {
  const rows = useQuery(api.resortPermits.queue, {});
  const decide = useMutation(api.resortPermits.decide);
  const { error, pending, run } = useAction();
  const [rejecting, setRejecting] = useState<Id<"resorts"> | null>(null);
  const [note, setNote] = useState("");
  if (!rows?.length) return null;
  return (
    <Section variant="admin" title="Uploaded permits">
      <p className="mb-3 text-sm text-muted">Open the file, check the name, the business and the expiry date, then accept or say what is wrong.</p>
      {error ? <Alert>{error}</Alert> : null}
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.resortId} className="space-y-2 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="min-w-52 flex-1">
                <b>{r.name}</b>
                <span className="block text-xs text-muted">Sent {manilaDateTime(r.submittedAt)} · expires {r.expiresOn}</span>
              </span>
              {r.fileUrl ? <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className={btn.outline}>Open file</a> : <span className="text-xs text-danger">File missing</span>}
              <button type="button" className={btn.soft} disabled={pending} onClick={() => void run(() => decide({ resortId: r.resortId, accept: true }))}>Accept, on file until {r.expiresOn}</button>
              <button type="button" className={btn.outline} disabled={pending} onClick={() => { setRejecting(r.resortId); setNote(""); }}>Reject</button>
            </div>
            {rejecting === r.resortId ? (
              <div className="flex flex-wrap items-end gap-2">
                <label className="block min-w-64 flex-1 text-xs font-semibold">What is wrong (the owner sees this)
                  <input className={`${field} mt-1`} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The permit shown is for 2025." />
                </label>
                <button type="button" className={btn.danger} disabled={pending || note.trim().length < 3}
                  onClick={() => void run(async () => { await decide({ resortId: r.resortId, accept: false, note }); setRejecting(null); })}>Reject</button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}
