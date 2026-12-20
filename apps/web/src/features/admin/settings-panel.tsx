"use client";

import { api } from "@kadao/backend/api";
import { OPS_SETTINGS, SERVICE_LABELS, type LaunchService, type OpsSetting, type TenantConfig } from "@kadao/core";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { Card, CardHeader } from "@/components/ui/card";
import { Alert, btn, Pill } from "@/components/ui/console-ui";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { PageLoading } from "@/components/ui/loading";
import { manilaToday } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { toCentavos } from "./money-input";
import { SetupSteps } from "./setup-steps";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import type { FunctionReturnType } from "convex/server";

const keyOf = (setting: OpsSetting) => `${setting.group}.${setting.key}`;
const sectionId = (section: string) => `rules-${section.toLowerCase().replace(/[^a-z]+/g, "-")}`;
const SECTIONS = [...new Set(OPS_SETTINGS.map((setting) => setting.section))];
const UNIT: Record<OpsSetting["unit"], string> = { seconds: "seconds", minutes: "minutes", hours: "hours", days: "days", count: "", percent: "%", pesos: "pesos", time: "" };

function shown(config: TenantConfig, setting: OpsSetting): string {
  const value = (config[setting.group] as unknown as Record<string, number | string>)[setting.key];
  if (value === undefined) return "";
  return setting.unit === "pesos" ? String(Number(value) / 100) : String(value);
}

function parsed(setting: OpsSetting, text: string): number | string {
  if (setting.unit === "time") return text.trim();
  if (setting.unit === "pesos") return toCentavos(text);
  return Number(text);
}

function ActivateInitialSettings({ version }: { version: number }) {
  const activate = useMutation(api.admin.activateInitialSettings);
  const { error, pending, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  return <div className="mt-3 space-y-2">
    {confirm && <p className="text-sm text-muted">Starting today, new bookings will use operations version v{version}.</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={pending} onClick={() => {
        if (confirm) void run(() => activate({ version }));
        else setConfirm(true);
      }}>{pending ? "Activating..." : confirm ? "Confirm activation" : "Activate today"}</Button>
      {confirm && <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirm(false)}>Cancel</Button>}
    </div>
    {error && <Alert>{error}</Alert>}
  </div>;
}

/** Most towns start with the recommended rules: publish them without reading through every field. */
function PublishRecommended({ today, onSave }: { today: string; onSave: (version: { version: number; effectiveFrom: string }) => void }) {
  const create = useMutation(api.admin.createSettingsVersion);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  return <div className="mt-4 space-y-3">
    <Button type="button" disabled={pending} onClick={async () => {
      if (!await confirm({ title: "Publish the recommended settings?", body: "Starts today. Your published fees start applying to new bookings too.", confirmLabel: "Publish settings" })) return;
      void run(async () => {
        const result = await create({ effectiveFrom: today, approvalRef: "Initial launch, recommended settings", values: {}, initial: true });
        onSave({ version: result.version, effectiveFrom: today });
      });
    }}>{pending ? "Publishing…" : "Publish recommended settings"}</Button>
    {error && <Alert>{error}</Alert>}
  </div>;
}

export function SettingsPanel() {
  const today = manilaToday();
  const data = useQuery(api.admin.settings, { onDate: today });
  const { results: rows, status, loadMore } = usePaginatedQuery(api.admin.settingsPage, {}, { initialNumItems: 10 });
  const [saved, setSaved] = useState<{ version: number; effectiveFrom: string } | null>(null);

  if (!data) return <PageLoading label="Loading operations settings…" />;

  const config = data.inForceSettings;
  const savedFrom = saved && (data.versions.find(({ version }) => version === saved.version)?.effectiveFrom ?? saved.effectiveFrom);
  const scheduled = data.versions.find((version) => version.approvalRef !== null && version.effectiveFrom > today);
  const versionBadge = (version: (typeof rows)[number]) =>
    version.version === data.inForceVersion ? <Pill tone="success">In force</Pill> :
    version.effectiveFrom > today ? <Pill tone="primary">Scheduled</Pill> : null;
  const services = data.canManageServices ? <ServiceLaunchControls services={data.services} /> : null;
  const emptyHistory = status === "LoadingFirstPage" ? "Loading settings versions…" : "No settings versions yet.";

  return (
    <div className="space-y-6">
      <SetupSteps here="settings" />
      {/* Until the first version is published, that comes first. */}
      {config && services}
      <Card as="section" aria-labelledby="settings-editor" className="p-5 sm:p-8">
        <CardHeader className="justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="settings-editor" className="text-lg font-bold text-ink">Operations settings</h2>
            {data.inForceVersion !== null ? <Pill tone="success">v{data.inForceVersion} in force</Pill> : <Pill tone="warning">Not published yet</Pill>}
          </div>
          {(config || data.initialSettings) && <Link href="/admin/fees" className={btn.outline}>{config || data.initialFeeSchedule !== null ? "Kadao Fees" : "Set up initial fees"}</Link>}
        </CardHeader>
        <p className="mt-3 text-sm text-muted">Existing bookings keep the rules they were created with.</p>
        {scheduled && <p className="mt-3 text-sm text-muted"><Pill tone="primary">Scheduled</Pill> v{scheduled.version} takes effect on {scheduled.effectiveFrom} (Manila date).</p>}
        {!config && scheduled && data.canManageServices && <ActivateInitialSettings key={scheduled.version} version={scheduled.version} />}
        {!config && <p role="status" className="mt-4 rounded-input bg-warning-soft p-3 text-sm text-warning">{data.initialSettings ? (data.initialFeeSchedule === null ? "Publish your Kadao fees first. Then come back here." : `Your fees (version ${data.initialFeeSchedule}) are published and waiting for this step. Publish the recommended rules now, or change them below first. You can change every rule later.`) : scheduled ? `Operations become available on ${scheduled.effectiveFrom} (Manila date).` : "A Super Admin must publish the initial operations version."}</p>}
        {!config && data.initialSettings && data.initialFeeSchedule !== null && <PublishRecommended today={today} onSave={setSaved} />}
      </Card>

      {!config && services}

      {saved && savedFrom && <Card className="p-5 text-sm sm:px-8">
        <p role="status"><Pill tone={savedFrom > today ? "primary" : "success"}>{savedFrom > today ? "Scheduled" : "Saved"}</Pill> Version v{saved.version} is effective from {savedFrom} (Manila date).</p>
      </Card>}

      {config ? <SettingsEditor key={data.inForceVersion} config={config} initial={false} canEditDeposit={data.canManageServices} today={today} onSave={setSaved} />
        : data.initialSettings && data.initialFeeSchedule !== null && <SettingsEditor key="initial" config={data.initialSettings} initial canEditDeposit today={today} onSave={setSaved} />}

      <Card as="section" aria-labelledby="settings-history" className="overflow-hidden">
        <CardHeader className="justify-between gap-3 border-b border-line px-5 py-6 sm:px-8">
          <h2 id="settings-history" className="text-lg font-bold">Version history</h2>
          <Link href="/admin/activity" className={btn.outline}>Activity Log</Link>
        </CardHeader>
        <div className="divide-y divide-line px-5 sm:hidden">
          {rows.map((version) => <dl key={version.version} className="space-y-2 py-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted">Version</dt><dd className="flex items-center gap-2 font-bold">v{version.version} {versionBadge(version)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Effective from</dt><dd>{version.effectiveFrom}</dd></div>
            <div className="flex justify-between gap-2"><dt className="shrink-0 text-muted">Reference</dt><dd className="min-w-0 text-right break-words">{version.approvalRef ?? "—"}</dd></div>
          </dl>)}
          {!rows.length && <p className="py-4 text-sm text-muted">{emptyHistory}</p>}
        </div>
        <div className="hidden sm:block">
          <VersionsTable rows={rows} inForceVersion={data.inForceVersion} today={today} complete={status === "Exhausted"} empty={emptyHistory} />
        </div>
        <AdminLoadMore status={status} loadMore={loadMore} label="settings versions" automatic={false} />
      </Card>
    </div>
  );
}

type SettingsVersion = FunctionReturnType<typeof api.admin.settingsPage>["page"][number];
const versionCol = dataColumns<SettingsVersion>();

function VersionsTable({ rows, inForceVersion, today, complete, empty }: { rows: SettingsVersion[]; inForceVersion: number | null; today: string; complete: boolean; empty: string }) {
  const columns = useMemo(() => versionCol.columns([
    versionCol.accessor("version", {
      header: "Version", meta: { className: "whitespace-nowrap font-bold" },
      cell: ({ row: { original: version } }) => (
        <>v{version.version} {version.version === inForceVersion ? <Pill tone="success">In force</Pill> : version.effectiveFrom > today ? <Pill tone="primary">Scheduled</Pill> : null}</>
      ),
    }),
    versionCol.accessor("effectiveFrom", { header: "Effective from", meta: { className: "whitespace-nowrap tabular-nums" } }),
    versionCol.accessor("approvalRef", { header: "Reference", sortUndefined: "last", meta: { className: "whitespace-normal break-words" }, cell: ({ getValue }) => getValue() ?? "—" }),
  ]), [inForceVersion, today]);
  return (
    <DataTable label="Settings versions" data={rows} columns={columns} getRowId={(version) => String(version.version)} complete={complete} empty={empty}
      className="[&_td]:px-5 [&_td]:py-4 [&_th]:px-5 [&_th]:py-3" />
  );
}

function ServiceLaunchControls({ services }: { services: Record<LaunchService, boolean> }) {
  const setAvailability = useMutation(api.admin.setServiceAvailability);
  const { error, pending, run } = useAction();
  return (
    <Card as="section" aria-labelledby="service-launch" className="p-5 sm:p-8">
      <h2 id="service-launch" className="text-lg font-bold text-ink">Service launch</h2>
      <p className="mt-2 text-sm text-muted">Paused services show Coming soon and stop accepting new bookings. Existing bookings can still be managed. Enabled services still need their usual setup before taking bookings.</p>
      <ul className="mt-4 divide-y divide-line">
        {(Object.keys(SERVICE_LABELS) as LaunchService[]).map((service) => (
          <li key={service} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{SERVICE_LABELS[service]}</span>
              <Pill tone={services[service] ? "success" : "warning"}>{services[service] ? "Enabled" : "Coming soon"}</Pill>
            </div>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => setAvailability({ service, enabled: !services[service] }))}>
              {services[service] ? "Pause" : "Enable"} {SERVICE_LABELS[service].toLowerCase()}
            </Button>
          </li>
        ))}
      </ul>
      {error && <Alert>{error}</Alert>}
    </Card>
  );
}

function SettingsEditor({ config, initial, canEditDeposit, today, onSave }: {
  initial: boolean;
  canEditDeposit: boolean;
  config: TenantConfig;
  today: string;
  onSave: (version: { version: number; effectiveFrom: string }) => void;
}) {
  const create = useMutation(api.admin.createSettingsVersion);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<Record<string, string>>({});
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [approvalRef, setApprovalRef] = useState("");
  const value = (setting: OpsSetting) => form[keyOf(setting)] ?? shown(config, setting);
  const changed = OPS_SETTINGS.filter((setting) => value(setting) !== shown(config, setting));
  const count = `${changed.length} unsaved change${changed.length === 1 ? "" : "s"}`;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] lg:items-start">
      <Card className="p-3 lg:sticky lg:top-6">
        <nav aria-label="Rule sections" className="flex gap-2 overflow-x-auto lg:flex-col">
          {SECTIONS.map((section) => <a key={section} href={`#${sectionId(section)}`} className={`${btn.outline} shrink-0 whitespace-nowrap lg:justify-start lg:whitespace-normal`}>{section}</a>)}
          <a href="#review-save" className={`${btn.outline} shrink-0 lg:justify-start`}>Review &amp; save</a>
        </nav>
      </Card>
      <form className="min-w-0 space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (pending || (!initial && !changed.length) || !approvalRef.trim()) return;
        void run(async () => {
          const values = Object.fromEntries(changed.map((setting) => [keyOf(setting), parsed(setting, value(setting))]));
          const result = await create({ effectiveFrom, approvalRef, values, initial: initial || undefined });
          onSave({ version: result.version, effectiveFrom });
          setForm({});
          setApprovalRef("");
        });
      }}>
        {SECTIONS.map((section) => (
          <Card as="section" id={sectionId(section)} key={section} className="scroll-mt-24 p-5 sm:p-8">
            <h3 className="mb-4 border-b border-line pb-3 text-base font-bold text-ink">{section}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {OPS_SETTINGS.filter((setting) => setting.section === section).map((setting) => (
                <label key={keyOf(setting)} className="grid min-w-0 content-start gap-1 text-sm font-semibold text-ink">
                  <span className="flex flex-wrap items-center gap-2">
                    {setting.label}{UNIT[setting.unit] ? ` (${UNIT[setting.unit]})` : ""}
                    {!canEditDeposit && keyOf(setting) === "fees.depositPercent" && <Pill>Super Admin only</Pill>}
                    {value(setting) !== shown(config, setting) && <Pill tone="warning">Edited</Pill>}
                  </span>
                  <Input type={setting.unit === "time" ? "time" : "number"}
                    required
                    disabled={pending || (!canEditDeposit && keyOf(setting) === "fees.depositPercent")}
                    step={setting.unit === "pesos" ? "0.01" : setting.unit === "time" ? undefined : "1"}
                    min={setting.unit === "time" ? undefined : setting.min}
                    max={setting.unit === "time" ? undefined : setting.max}
                    value={value(setting)}
                    onChange={(event) => {
                      const next = event.target.value;
                      setForm((current) => ({ ...current, [keyOf(setting)]: next }));
                    }}
 />
                  <span className="text-xs font-normal text-muted">{setting.hint}{setting.unit !== "time" ? ` Allowed range: ${setting.min}–${setting.max}.` : ""}</span>
                </label>
              ))}
            </div>
          </Card>
        ))}

        <Card as="section" id="review-save" className="scroll-mt-24 space-y-4 p-5 sm:p-8">
          <CardHeader className="justify-between">
            <h3 className="text-base font-bold text-ink">Review and save a new version</h3>
            <Pill tone={changed.length ? "warning" : "neutral"}>{initial ? "Initial version" : count}</Pill>
          </CardHeader>
          {changed.length > 0 && <ul aria-label="Pending rule changes" className="divide-y divide-line rounded-input border border-line px-4 text-sm">
            {changed.map((setting) => <li key={keyOf(setting)} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">{setting.label}</span>
              <span className="tabular-nums text-muted"><span className="sr-only">Before </span>{shown(config, setting) || "—"} <span aria-hidden>→</span><span className="sr-only"> after </span> <strong className="text-ink">{value(setting) || "—"}</strong> {UNIT[setting.unit]}</span>
            </li>)}
          </ul>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold text-ink">
              Effective from
              <DatePicker required disabled={pending} min={today} value={effectiveFrom} onChange={(day) => setEffectiveFrom(day)} />
              <span className="text-xs font-normal text-muted">Today or later, Manila time.</span>
            </label>
            <label className="grid gap-1 text-sm font-semibold text-ink">
              Reference
              <Input required disabled={pending} maxLength={80} placeholder="e.g. Ops review 2026-12" value={approvalRef} onChange={(event) => setApprovalRef(event.target.value)} />
              <span className="text-xs font-normal text-muted">Record why this changed for the Activity Log.</span>
            </label>
          </div>
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button type="submit" disabled={pending || (!initial && !changed.length) || !approvalRef.trim()} >{pending ? "Saving…" : initial ? "Publish initial settings" : "Save as new version"}</Button>
            {changed.length > 0 && <Button type="button" variant="outline" disabled={pending} onClick={() => {
              setForm({});
              setApprovalRef("");
              setEffectiveFrom(today);
            }}>Undo changes</Button>}
          </div>
        </Card>
      </form>
      {changed.length > 0 && <Card className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-2 p-3 lg:hidden">
        <span className="text-sm font-semibold text-muted">{count}</span>
        <a className={btn.primary} href="#review-save">Review changes</a>
      </Card>}
    </div>
  );
}
