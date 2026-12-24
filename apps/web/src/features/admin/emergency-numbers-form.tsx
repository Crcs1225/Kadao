"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Alert, Section } from "@/components/ui/console-ui";
import { Loading } from "@/components/ui/loading";
import { TENANT } from "@/features/site/site-parts";

import { useAction } from "./use-action";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

type Row = { label: string; number: string; verified: boolean };

/** The town's police, rescue and health numbers on every SOS page. 911 is always there. */
export function EmergencyNumbers() {
  const saved = useQuery(api.catalog.emergencyNumbers, { tenantSlug: TENANT, all: true });
  return (
    <Section variant="admin" title="Emergency numbers">
      <p className="mb-4 text-sm text-muted">Shown on the SOS page after 911. People can call a number only after someone here has called it and ticked the box.</p>
      {saved === undefined ? <Loading /> : <Form key={JSON.stringify(saved)} saved={saved.filter((n) => n.number !== "911").map((n) => ({ ...n, number: /\d/.test(n.number) ? n.number : "" }))} />}
    </Section>
  );
}

function Form({ saved }: { saved: Row[] }) {
  const save = useMutation(api.admin.setEmergencyNumbers);
  const { error, pending, run } = useAction();
  const [rows, setRows] = useState<Row[]>(saved);
  const set = (i: number, change: Partial<Row>) => setRows(rows.map((row, at) => (at === i ? { ...row, ...change } : row)));
  const changed = JSON.stringify(rows) !== JSON.stringify(saved);
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void run(() => save({ numbers: rows })); }}>
      {rows.length === 0 ? <p className="rounded-2xl bg-warning-soft p-3 text-sm text-ink">No local numbers yet. SOS lists only 911.</p> : null}
      <ul className="space-y-3">
        {rows.map((row, i) => (
          <li key={i} className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="text-sm font-semibold">Name<Input className="mt-1" required minLength={2} maxLength={60} placeholder="e.g. Bolinao Police" value={row.label} onChange={(event) => set(i, { label: event.target.value })} /></label>
            {/* A new number was not called yet. */}
            <label className="text-sm font-semibold">Number<Input className="mt-1" type="tel" required maxLength={24} value={row.number} onChange={(event) => set(i, { number: event.target.value, verified: false })} /></label>
            <Button type="button" variant="outline" aria-label={`Remove ${row.label || "this number"}`} onClick={() => setRows(rows.filter((_, at) => at !== i))}><Trash2 size={16} aria-hidden /></Button>
            <label className="flex items-center gap-2 text-sm sm:col-span-3"><Checkbox checked={row.verified} onCheckedChange={(checked) => set(i, { verified: checked === true })} />I called this number and it is right</label>
          </li>
        ))}
      </ul>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="inline-flex items-center gap-2" disabled={pending || rows.length >= 12} onClick={() => setRows([...rows, { label: "", number: "", verified: false }])}><Plus size={16} aria-hidden />Add a number</Button>
        <Button type="submit" disabled={pending || !changed}>{pending ? "Saving…" : "Save numbers"}</Button>
      </div>
    </form>
  );
}
