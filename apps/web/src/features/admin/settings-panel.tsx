"use client";

import { api } from "@kadao/backend/api";
import { OPS_SETTINGS, type OpsSetting, type TenantConfig } from "@kadao/core";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";

import { Card, CardHeader } from "@/components/ui/card";
import { Alert, btn, field, Pill } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { manilaToday } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { toCentavos } from "./money-input";
import { useAction } from "./use-action";

const keyOf = (s: OpsSetting) => `${s.group}.${s.key}`;
const UNIT: Record<OpsSetting["unit"], string> = { seconds: "seconds", minutes: "minutes", hours: "hours", days: "days", count: "", percent: "%", pesos: "₱", time: "HH:mm" };
const SECTIONS = [...new Set(OPS_SETTINGS.map((s) => s.section))];

/** The value in force for a setting, as typed in the form (pesos as pesos). */
function shown(config: TenantConfig, s: OpsSetting): string {
  const v = (config[s.group] as unknown as Record<string, number | string>)[s.key];
  if (v === undefined) return "";
  return s.unit === "pesos" ? String(Number(v) / 100) : String(v);
}

/** What the admin typed, in the stored unit (centavos for pesos). */
function parsed(s: OpsSetting, text: string): number | string {
  if (s.unit === "time") return text.trim();
  if (s.unit === "pesos") return toCentavos(text);
  return Number(text);
}

/**
 * D-10: operations settings, one new version per change. Kadao's own fees are not here: the super
 * admin drafts them on the Kadao fees page and the LGU approves them.
 */
export function SettingsPanel() {
  const data = useQuery(api.admin.settings, { onDate: manilaToday() });
  const create = useMutation(api.admin.createSettingsVersion);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<Record<string, string>>({});
  const [effectiveFrom, setEffectiveFrom] = useState(manilaToday());
  const [approvalRef, setApprovalRef] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const { results: rows, status, loadMore } = usePaginatedQuery(api.admin.settingsPage, {}, { initialNumItems: 10 });

  if (!data) return <PageLoading />;
  const config = data.inForceSettings;
  if (!config) return <Alert>No settings are in force yet.</Alert>;

  const value = (s: OpsSetting) => form[keyOf(s)] ?? shown(config, s);
  const changed = OPS_SETTINGS.filter((s) => form[keyOf(s)] !== undefined && form[keyOf(s)] !== shown(config, s));
  const todaChanged = changed.some((s) => s.toda);

  return (
    <div className="space-y-6">
      <Card as="section" aria-labelledby="settings-editor" className="overflow-hidden rounded-[2.5rem]">
        <CardHeader className="flex-wrap justify-between gap-2 border-b border-line px-5 py-6 sm:px-8">
          <h2 id="settings-editor" className="text-lg font-bold">Operations settings</h2>
          {data.inForceVersion !== null ? <Pill tone="success">v{data.inForceVersion} in force today</Pill> : null}
        </CardHeader>
        <p className="px-5 pt-5 text-sm text-muted sm:px-8">
          Change only what you need and save it as a new version. Bookings already made keep the settings they were made with.
          Values marked <Pill tone="primary">TODA</Pill> are agreed with TODA: enter the TODA agreement as the reference.
          Kadao&apos;s own fees are on the <Link href="/admin/fees" className="font-semibold text-primary underline">Kadao fees</Link> page.
        </p>
        <form
          className="divide-y divide-line px-5 sm:px-8"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(null);
            void run(async () => {
              const values = Object.fromEntries(changed.map((s) => [keyOf(s), parsed(s, value(s))]));
              const r = await create({ effectiveFrom, approvalRef, values });
              setSaved(r.version);
              setForm({});
              setApprovalRef("");
            });
          }}
        >
          {SECTIONS.map((section) => (
            <section key={section} className="py-5">
              <h3 className="mb-3 text-sm font-bold">{section}</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                {OPS_SETTINGS.filter((s) => s.section === section).map((s) => (
                  <label key={keyOf(s)} className="grid gap-1 text-sm font-semibold text-ink">
                    <span className="flex flex-wrap items-center gap-2">
                      {s.label}{UNIT[s.unit] && s.unit !== "time" ? ` (${UNIT[s.unit]})` : ""}
                      {s.toda ? <Pill tone="primary">TODA</Pill> : null}
                    </span>
                    <input
                      className={field}
                      type={s.unit === "time" ? "text" : "number"}
                      inputMode={s.unit === "time" ? "numeric" : "decimal"}
                      step={s.unit === "pesos" ? "0.01" : "1"}
                      min={s.unit === "time" ? undefined : s.min}
                      max={s.unit === "time" ? undefined : s.max}
                      value={value(s)}
                      onChange={(e) => setForm({ ...form, [keyOf(s)]: e.target.value })}
                    />
                    <span className="text-xs font-normal text-muted">{s.hint}{s.unit !== "time" ? ` ${s.min}–${s.max}${s.unit === "pesos" ? " pesos" : ""}.` : ""}</span>
                  </label>
                ))}
              </div>
            </section>
          ))}
          <section className="grid gap-4 py-5 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold text-ink">
              Effective from
              <input className={field} type="date" min={manilaToday()} value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
              <span className="text-xs font-normal text-muted">Today or later.</span>
            </label>
            <label className="grid gap-1 text-sm font-semibold text-ink">
              {todaChanged ? "TODA agreement reference" : "Reference"}
              <input className={field} placeholder={todaChanged ? "e.g. TODA resolution 2026-04" : "e.g. Ops review 2026-12"} value={approvalRef} onChange={(e) => setApprovalRef(e.target.value)} />
              <span className="text-xs font-normal text-muted">{todaChanged ? "A TODA-agreed value changed: record the agreement." : "Why this changed, for the activity log."}</span>
            </label>
          </section>
          <div className="space-y-3 py-5">
            {error ? <Alert>{error}</Alert> : null}
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={pending || changed.length === 0 || !approvalRef.trim()} className={btn.primary}>
                {pending ? "Saving…" : changed.length ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"} as a new version` : "No changes yet"}
              </button>
              {changed.length ? <button type="button" className={btn.outline} onClick={() => setForm({})}>Undo changes</button> : null}
              {saved ? <span role="status" className="text-sm text-success">Saved as v{saved}. It applies from its effective date.</span> : null}
            </div>
          </div>
        </form>
      </Card>
      <Card as="section" aria-labelledby="settings-history" className="overflow-hidden rounded-[2.5rem]">
        <CardHeader className="border-b border-line px-5 py-6 sm:px-8">
          <h2 id="settings-history" className="text-lg font-bold">Version history</h2>
        </CardHeader>
        <AdminTable label="Settings versions" className="min-w-[32rem] [&_td]:px-4 [&_td]:py-4 [&_td:first-child]:pl-5 [&_th]:px-4 [&_th]:py-4 [&_th:first-child]:pl-5 sm:[&_td:first-child]:pl-8 sm:[&_th:first-child]:pl-8">
          <thead className={adminTableHeader}>
            <tr>
              <th scope="col">Version</th>
              <th scope="col">Effective from</th>
              <th scope="col">Reference</th>
            </tr>
          </thead>
          <tbody className={adminTableRows}>
            {rows?.map((v) => (
              <tr key={v.version} className="hover:bg-slate-50">
                <td className="whitespace-nowrap font-bold">
                  v{v.version} {v.version === data.inForceVersion ? <Pill tone="success">in force</Pill> : null}
                </td>
                <td className="whitespace-nowrap tabular-nums">{v.effectiveFrom}</td>
                <td className="break-words">{v.approvalRef ?? "—"}</td>
              </tr>
            ))}
            {!rows?.length ? <tr><td colSpan={3} className="text-muted">No settings versions yet.</td></tr> : null}
          </tbody>
        </AdminTable>
        <p className="px-5 py-4 text-xs text-muted sm:px-8">What changed in each version is in the Activity Log.</p>
        <AdminLoadMore status={status} loadMore={loadMore} label="settings versions" />
      </Card>
    </div>
  );
}
