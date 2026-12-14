"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Eye, Pencil, Trash2, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/console-ui";
import { DialogClose } from "@/components/ui/dialog";
import { Modal as KadaoModal } from "@/components/ui/modal";
import { manilaDateTime, peso } from "@/lib/format";

import { fareCentavos } from "./money-input";
import { useAction } from "./use-action";
import { Loading } from "@/components/ui/loading";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

const DestinationMap = dynamic(() => import("@/features/maps/live-map").then((module) => module.LiveMap), {
  ssr: false, loading: () => <div className="h-64 rounded-2xl bg-primary-soft" />,
});

export type TableInfo = FunctionReturnType<typeof api.data.tables>[number];
type FieldInfo = NonNullable<TableInfo["fields"]>[number];
type FormValues = Record<string, string | boolean>;

/** A data-console record in a shadcn/ui Dialog, open while mounted. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <KadaoModal defaultOpen title={title} labelledBy={titleIdOf(title)} onClose={onClose} className="max-w-2xl overflow-hidden p-0 sm:p-0">
      <div className="flex max-h-[calc(100dvh-2rem-2px)] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 id={titleIdOf(title)} className="truncate text-lg font-bold">{title}</h2>
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Close"><X className="size-5" aria-hidden /></Button>
          </DialogClose>
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere] sm:p-5">{children}</div>
      </div>
    </KadaoModal>
  );
}

const titleIdOf = (title: string) => `record-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** How a stored value reads in the grid and the record view. */
export function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (key === "_creationTime" && typeof value === "number") return manilaDateTime(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return JSON.stringify(value);
}

// ───────────── form values <-> stored values ─────────────

function toForm(f: FieldInfo, value: unknown): string | boolean {
  if (f.type === "boolean") return value === true;
  if (value === null || value === undefined) return "";
  if (f.type === "money" || f.type === "nullableMoney") return String((value as number) / 100);
  if (f.type === "stringList") return (value as string[]).join("\n");
  return String(value);
}

function fromForm(f: FieldInfo, raw: string | boolean): unknown {
  if (f.type === "boolean") return raw === true;
  const s = String(raw);
  switch (f.type) {
    case "money": return fareCentavos(s) ?? Number.NaN;
    case "nullableMoney": return s.trim() === "" ? null : fareCentavos(s) ?? Number.NaN;
    case "number":
    case "integer": return s.trim() === "" ? Number.NaN : Number(s);
    case "optionalNumber": return s.trim() === "" ? null : Number(s);
    case "stringList": return s.split("\n").map((x) => x.trim()).filter(Boolean);
    case "nullableString":
    case "optionalString": return s.trim() === "" ? null : s;
    default: return s;
  }
}

function RefSelect({ f, value, onChange }: { f: FieldInfo; value: string; onChange: (v: string) => void }) {
  const options = useQuery(api.data.browse, { table: f.ref!, page: 0, pageSize: 500, sort: { field: "name", dir: "asc" } });
  return (
    <Select value={value} onValueChange={(v) => onChange(v)} required><SelectTrigger><SelectValue placeholder={options ? `Choose ${f.label.toLowerCase()}…` : "Loading…"} /></SelectTrigger><SelectContent>
      {options?.rows.map((r) => (
        <SelectItem key={r._id} value={r._id}>{String(r.name)}{typeof r.username === "string" ? ` (${r.username})` : ""}</SelectItem>
      ))}
    </SelectContent></Select>
  );
}

function FieldInput({ f, value, onChange }: { f: FieldInfo; value: string | boolean; onChange: (v: string | boolean) => void }) {
  const s = String(value);
  switch (f.type) {
    case "boolean":
      return <Checkbox checked={value === true} onCheckedChange={(checked) => onChange(checked === true)} />;
    case "text":
      return <Textarea className="h-28 py-2" value={s} onChange={(e) => onChange(e.target.value)} maxLength={f.max ?? 2000} />;
    case "stringList":
      return <Textarea className="h-28 py-2" value={s} onChange={(e) => onChange(e.target.value)} placeholder="One per line" />;
    case "enum":
      return (
        <Select value={s} onValueChange={(v) => onChange(v)}><SelectTrigger><SelectValue placeholder="Choose…" /></SelectTrigger><SelectContent>
          {f.options?.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent></Select>
      );
    case "time":
      return <Input type="time" value={s} onChange={(e) => onChange(e.target.value)} />;
    case "money":
    case "nullableMoney":
      return (
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">₱</span>
          <Input inputMode="decimal" className="pl-7" value={s} onChange={(e) => onChange(e.target.value)} placeholder={f.type === "nullableMoney" ? "None" : "0"} />
        </div>
      );
    case "number":
    case "optionalNumber":
    case "integer":
      return <Input type="number" step={f.type === "integer" ? 1 : "any"} placeholder={f.type === "optionalNumber" ? "None" : undefined} min={f.min} max={f.max} value={s} onChange={(e) => onChange(e.target.value)} />;
    case "ref":
      return <RefSelect f={f} value={s} onChange={onChange} />;
    default:
      return <Input value={s} onChange={(e) => onChange(e.target.value)} placeholder={f.type === "nullableString" || f.type === "optionalString" ? "None" : undefined} />;
  }
}

/** Create (no `row`) or edit form for an editable reference table. */
export function RecordForm({ table, row, onDone }: { table: TableInfo; row?: Record<string, unknown>; onDone: (id?: string) => void }) {
  const fields = (table.fields ?? []).filter((f) => !row || !f.createOnly);
  const [values, setValues] = useState<FormValues>(() => Object.fromEntries(fields.map((f) => [f.name, toForm(f, row?.[f.name])])));
  const create = useMutation(api.data.create);
  const update = useMutation(api.data.update);
  const { error, pending, run } = useAction();
  const latitude = String(values.lat ?? "").trim();
  const longitude = String(values.lng ?? "").trim();
  const lat = Number(latitude);
  const lng = Number(longitude);
  const destinationPin = latitude && longitude && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? [{ id: "destination", label: String(values.name || "Destination"), color: "#3A86FF", lat, lng }]
    : [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const out = Object.fromEntries(fields.map((f) => [f.name, fromForm(f, values[f.name] ?? "")]));
    let createdId: string | undefined;
    const ok = await run(async () => {
      if (row) await update({ table: table.name, id: String(row._id), values: out });
      else createdId = await create({ table: table.name, values: out });
    });
    if (ok) onDone(createdId);
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      {fields.map((f) => (
        <label key={f.name} className={f.type === "boolean" ? "flex items-center gap-3 text-sm font-semibold text-ink" : "block text-sm font-semibold text-ink"}>
          {f.type === "boolean" ? null : <span className="mb-1 block">{f.label}</span>}
          <FieldInput f={f} value={values[f.name] ?? ""} onChange={(v) => setValues((cur) => ({ ...cur, [f.name]: v }))} />
          {f.type === "boolean" ? f.label : null}
        </label>
      ))}
      {table.name === "destinations" ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">Destination pin</p>
          <p className="text-sm text-muted">Select the place on the map or enter latitude and longitude above. Saving updates the pin shown to customers.</p>
          <DestinationMap label="Choose destination coordinates" className="h-64 rounded-2xl"
            pins={destinationPin} onSelect={({ lat: nextLat, lng: nextLng }) => {
              if (!pending) setValues((current) => ({ ...current, lat: nextLat.toFixed(6), lng: nextLng.toFixed(6) }));
            }} />
        </div>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="outline" onClick={() => onDone()} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : row ? "Save changes" : "Create"}</Button>
      </div>
    </form>
  );
}

/** One record: every field, hidden ones revealable (logged), and edit / delete for reference data. */
export function RecordView({ table, id, onClose }: { table: TableInfo; id: string; onClose: () => void }) {
  const data = useQuery(api.data.record, { table: table.name, id });
  const reveal = useMutation(api.data.reveal);
  const remove = useMutation(api.data.remove);
  const [revealed, setRevealed] = useState<Record<string, unknown>>({});
  const [mode, setMode] = useState<"view" | "edit" | "confirmDelete">("view");
  const { error, pending, run } = useAction();
  const editable = table.fields !== null;

  if (data === undefined) return <Loading className="p-5" />;
  const { row, names } = data;
  const hidden = new Set(row._hidden);

  if (mode === "edit") return <RecordForm table={table} row={row} onDone={() => setMode("view")} />;

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      <dl className="divide-y divide-line rounded-2xl border border-line">
        {Object.entries(row).filter(([k]) => k !== "_hidden").map(([key, value]) => (
          <div key={key} className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[11rem_1fr] sm:gap-4">
            <dt className="font-semibold text-muted">{key}</dt>
            <dd className="min-w-0 break-words text-ink">
              {hidden.has(key) && !(key in revealed) ? (
                <Button type="button" variant="soft" className="inline-flex items-center gap-1.5" disabled={pending}
                  onClick={() => void run(async () => {
                    const r = await reveal({ table: table.name, id, field: key });
                    setRevealed((cur) => ({ ...cur, [key]: r.value }));
                  })}>
                  <Eye size={14} aria-hidden /> Hidden · reveal (logged)
                </Button>
              ) : (
                <>
                  <span className={typeof value === "object" && value !== null ? "font-mono text-xs" : undefined}>
                    {formatValue(key, key in revealed ? revealed[key] : value)}
                  </span>
                  {names[key] ? <span className="ml-2 text-muted">({names[key]})</span> : null}
                  {/(fare|price|rate|fee|amount)/i.test(key) && typeof value === "number" && key !== "_creationTime" ? <span className="ml-2 text-muted">= {peso(value)}</span> : null}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {editable ? (
        mode === "confirmDelete" ? (
          <div className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">
            <p className="font-semibold">Delete this record? This cannot be undone. Its values stay in the activity log.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setMode("view")} disabled={pending}>Keep it</Button>
              <Button type="button" variant="destructive" disabled={pending} onClick={() => void run(async () => {
                await remove({ table: table.name, id });
                onClose();
              })}>{pending ? "Deleting…" : "Delete"}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" className="inline-flex items-center gap-1.5 text-danger" onClick={() => setMode("confirmDelete")}>
              <Trash2 size={16} aria-hidden /> Delete
            </Button>
            <Button type="button" className="inline-flex items-center gap-1.5" onClick={() => setMode("edit")}>
              <Pencil size={16} aria-hidden /> Edit
            </Button>
          </div>
        )
      ) : (
        <p className="text-sm text-muted">
          Read-only here.{table.manageAt ? <> Changes go through <Link className="font-semibold text-primary underline" href={table.manageAt}>its admin page</Link>, where the rules are checked.</> : " It is changed only by the app's own rules."}
        </p>
      )}
    </div>
  );
}
