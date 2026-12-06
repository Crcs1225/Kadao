"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Eye, Pencil, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Alert, btn, field } from "@/components/ui/console-ui";
import { dialogFrame } from "@/components/ui/dialog-styles";
import { manilaDateTime, peso } from "@/lib/format";

import { fareCentavos } from "./money-input";
import { useAction } from "./use-action";
import { Loading } from "@/components/ui/loading";

export type TableInfo = FunctionReturnType<typeof api.data.tables>[number];
type FieldInfo = NonNullable<TableInfo["fields"]>[number];
type FormValues = Record<string, string | boolean>;

/** A native modal dialog that is open while mounted. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}
      className={`${dialogFrame} max-w-2xl overflow-hidden p-0`}>
      <div className="flex max-h-[calc(100dvh-2rem-2px)] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="truncate text-lg font-bold">{title}</h2>
          <button type="button" aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-cream" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere] sm:p-5">{children}</div>
      </div>
    </dialog>
  );
}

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
    case "stringList": return s.split("\n").map((x) => x.trim()).filter(Boolean);
    case "nullableString":
    case "optionalString": return s.trim() === "" ? null : s;
    default: return s;
  }
}

function RefSelect({ f, value, onChange }: { f: FieldInfo; value: string; onChange: (v: string) => void }) {
  const options = useQuery(api.data.browse, { table: f.ref!, page: 0, pageSize: 500, sort: { field: "name", dir: "asc" } });
  return (
    <select className={field} value={value} onChange={(e) => onChange(e.target.value)} required>
      <option value="">{options ? `Choose ${f.label.toLowerCase()}…` : "Loading…"}</option>
      {options?.rows.map((r) => (
        <option key={r._id} value={r._id}>{String(r.name)}{typeof r.username === "string" ? ` (${r.username})` : ""}</option>
      ))}
    </select>
  );
}

function FieldInput({ f, value, onChange }: { f: FieldInfo; value: string | boolean; onChange: (v: string | boolean) => void }) {
  const s = String(value);
  switch (f.type) {
    case "boolean":
      return <input type="checkbox" className="size-5 accent-primary" checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
    case "text":
      return <textarea className={`${field} h-28 py-2`} value={s} onChange={(e) => onChange(e.target.value)} maxLength={f.max ?? 2000} />;
    case "stringList":
      return <textarea className={`${field} h-28 py-2`} value={s} onChange={(e) => onChange(e.target.value)} placeholder="One per line" />;
    case "enum":
      return (
        <select className={field} value={s} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case "time":
      return <input type="time" className={field} value={s} onChange={(e) => onChange(e.target.value)} />;
    case "money":
    case "nullableMoney":
      return (
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">₱</span>
          <input inputMode="decimal" className={`${field} pl-7`} value={s} onChange={(e) => onChange(e.target.value)} placeholder={f.type === "nullableMoney" ? "None" : "0"} />
        </div>
      );
    case "number":
    case "integer":
      return <input type="number" step={f.type === "integer" ? 1 : "any"} min={f.min} max={f.max} className={field} value={s} onChange={(e) => onChange(e.target.value)} />;
    case "ref":
      return <RefSelect f={f} value={s} onChange={onChange} />;
    default:
      return <input className={field} value={s} onChange={(e) => onChange(e.target.value)} placeholder={f.type === "nullableString" || f.type === "optionalString" ? "None" : undefined} />;
  }
}

/** Create (no `row`) or edit form for an editable reference table. */
export function RecordForm({ table, row, onDone }: { table: TableInfo; row?: Record<string, unknown>; onDone: (id?: string) => void }) {
  const fields = (table.fields ?? []).filter((f) => !row || !f.createOnly);
  const [values, setValues] = useState<FormValues>(() => Object.fromEntries(fields.map((f) => [f.name, toForm(f, row?.[f.name])])));
  const create = useMutation(api.data.create);
  const update = useMutation(api.data.update);
  const { error, pending, run } = useAction();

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
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <button type="button" className={btn.outline} onClick={() => onDone()} disabled={pending}>Cancel</button>
        <button type="submit" className={btn.primary} disabled={pending}>{pending ? "Saving…" : row ? "Save changes" : "Create"}</button>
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
                <button type="button" className={`${btn.soft} inline-flex items-center gap-1.5`} disabled={pending}
                  onClick={() => void run(async () => {
                    const r = await reveal({ table: table.name, id, field: key });
                    setRevealed((cur) => ({ ...cur, [key]: r.value }));
                  })}>
                  <Eye size={14} aria-hidden /> Hidden · reveal (logged)
                </button>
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
              <button type="button" className={btn.outline} onClick={() => setMode("view")} disabled={pending}>Keep it</button>
              <button type="button" className={btn.danger} disabled={pending} onClick={() => void run(async () => {
                await remove({ table: table.name, id });
                onClose();
              })}>{pending ? "Deleting…" : "Delete"}</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={`${btn.outline} inline-flex items-center gap-1.5 text-danger`} onClick={() => setMode("confirmDelete")}>
              <Trash2 size={16} aria-hidden /> Delete
            </button>
            <button type="button" className={`${btn.primary} inline-flex items-center gap-1.5`} onClick={() => setMode("edit")}>
              <Pencil size={16} aria-hidden /> Edit
            </button>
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
