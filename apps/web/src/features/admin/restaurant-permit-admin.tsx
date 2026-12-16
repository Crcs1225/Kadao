"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { addDays, dayText, RESTAURANT_PAPER_LABEL, type RestaurantPaperKind } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Alert, btn, Pill, Section } from "@/components/ui/console-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { manilaDateTime, manilaToday } from "@/lib/format";

import { useAction } from "./use-action";

const KINDS = Object.keys(RESTAURANT_PAPER_LABEL) as RestaurantPaperKind[];

/** G-06: business permits and barangay clearances restaurant owners uploaded. Accept puts it on file until its expiry. */
export function RestaurantPermitQueue() {
  const rows = useQuery(api.restaurantPermits.queue, {});
  const decide = useMutation(api.restaurantPermits.decide);
  const { error, pending, run } = useAction();
  const [rejecting, setRejecting] = useState<Id<"restaurants"> | null>(null);
  const [note, setNote] = useState("");
  if (!rows?.length) return null;
  return (
    <Section variant="admin" title="Uploaded restaurant papers">
      <p className="mb-3 text-sm text-muted">Open the file, check the business name and the expiry date, then accept or say what is wrong.</p>
      {error ? <Alert>{error}</Alert> : null}
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.restaurantId} className="space-y-2 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="min-w-52 flex-1">
                <b>{r.name}</b>
                <span className="block text-xs text-muted">{RESTAURANT_PAPER_LABEL[r.kind]} · sent {manilaDateTime(r.submittedAt)} · expires {dayText(r.expiresOn, true)}</span>
              </span>
              {r.fileUrl ? <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className={btn.outline}>Open file</a> : <span className="text-xs text-danger">File missing</span>}
              <Button type="button" variant="soft" disabled={pending} onClick={() => void run(() => decide({ restaurantId: r.restaurantId, accept: true }))}>Accept, on file until {dayText(r.expiresOn, true)}</Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => { setRejecting(r.restaurantId); setNote(""); }}>Reject</Button>
            </div>
            {rejecting === r.restaurantId ? (
              <div className="flex flex-wrap items-end gap-2">
                <label className="block min-w-64 flex-1 text-xs font-semibold">What is wrong (the owner sees this)
                  <Input className="mt-1" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The clearance shown is for 2025." />
                </label>
                <Button type="button" variant="destructive" disabled={pending || note.trim().length < 3}
                  onClick={() => void run(async () => { await decide({ restaurantId: r.restaurantId, accept: false, note }); setRejecting(null); })}>Reject</Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The paper on file in the admin table, and a form to record one seen in person (or clear it). */
export function RestaurantPaperCell({ restaurantId, permit }: { restaurantId: Id<"restaurants">; permit: { kind: RestaurantPaperKind; expiresOn: string } | null }) {
  const record = useMutation(api.restaurantPermits.record);
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RestaurantPaperKind>(permit?.kind ?? "business_permit");
  const [expiresOn, setExpiresOn] = useState("");
  const today = manilaToday();
  const valid = !!permit && permit.expiresOn >= today;
  return (
    <div className="space-y-1">
      <Pill tone={valid ? "primary" : "warning"}>{valid ? "Verified" : "Pending"}</Pill>
      <p className="text-xs text-muted">{permit ? `${RESTAURANT_PAPER_LABEL[permit.kind]} · ${valid ? "until" : "expired"} ${dayText(permit.expiresOn, true)}` : "No paper on file"}</p>
      {open ? (
        <div className="space-y-2 pt-1">
          <Select value={kind} onValueChange={(v) => setKind(v as RestaurantPaperKind)}><SelectTrigger aria-label="Paper"><SelectValue /></SelectTrigger><SelectContent>
            {KINDS.map((k) => <SelectItem key={k} value={k}>{RESTAURANT_PAPER_LABEL[k]}</SelectItem>)}
          </SelectContent></Select>
          <DatePicker aria-label="Expires on" min={today} max={addDays(today, 3 * 365)} value={expiresOn} onChange={(day) => setExpiresOn(day)} />
          {error ? <Alert>{error}</Alert> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={pending || !expiresOn} onClick={() => void run(async () => { await record({ restaurantId, kind, expiresOn }); setOpen(false); setExpiresOn(""); })}>Save</Button>
            {permit ? <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void run(async () => { await record({ restaurantId, kind: null }); setOpen(false); })}>Clear</Button> : null}
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline text-xs text-primary" onClick={() => setOpen(true)}>Record paper seen in person</Button>
      )}
    </div>
  );
}
