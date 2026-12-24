"use client";

import { api } from "@kadao/backend/api";
import { dayText, OPS_SETTINGS, opsSettingProblem, SERVICE_LABELS, type LaunchService, type OpsSetting, type TenantConfig } from "@kadao/core";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { Card, CardHeader } from "@/components/ui/card";
import { Alert, btn, Pill } from "@/components/ui/console-ui";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
    {confirm && <p className="text-sm text-muted">Starting today, new bookings use version {version} of the booking rules.</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={pending} onClick={() => {
        if (confirm) void run(() => activate({ version }));
        else setConfirm(true);
      }}>{pending ? "Starting…" : confirm ? "Yes, start today" : "Start today instead"}</Button>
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
      if (!await confirm({ title: "Publish the recommended rules?", body: "Starts today. Your published fees start applying to new bookings too.", confirmLabel: "Publish rules" })) return;
      void run(async () => {
        const result = await create({ effectiveFrom: today, approvalRef: "Initial launch, recommended settings", values: {}, initial: true });
        onSave({ version: result.version, effectiveFrom: today });
      });
    }}>{pending ? "Publishing…" : "Publish recommended rules"}</Button>
    {error && <Alert>{error}</Alert>}
  </div>;
}

export function SettingsPanel() {
  const today = manilaToday();
  const data = useQuery(api.admin.settings, { onDate: today });
  const { results: rows, status, loadMore } = usePaginatedQuery(api.admin.settingsPage, {}, { initialNumItems: 10 });
  const [saved, setSaved] = useState<{ version: number; effectiveFrom: string } | null>(null);

  if (!data) return <PageLoading label="Loading settings…" />;

  const config = data.inForceSettings;
  const savedFrom = saved && (data.versions.find(({ version }) => version === saved.version)?.effectiveFrom ?? saved.effectiveFrom);
  const scheduled = data.versions.find((version) => version.approvalRef !== null && version.effectiveFrom > today);
  const versionBadge = (version: (typeof rows)[number]) =>
    version.version === data.inForceVersion ? <Pill tone="success">In use</Pill> :
    version.effectiveFrom > today ? <Pill tone="primary">Scheduled</Pill> : null;
  const services = data.canManageServices ? <ServiceLaunchControls services={data.services} /> : null;
  const emptyHistory = status === "LoadingFirstPage" ? "Loading versions…" : "Nothing published yet.";

  return (
    <div className="space-y-6">
      <SetupSteps here="settings" />
      {/* Until the first version is published, that comes first. */}
      {config && services}
      <Card as="section" aria-labelledby="settings-editor" className="p-5 sm:p-8">
        <CardHeader className="justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="settings-editor" className="text-lg font-bold text-ink">Booking rules</h2>
            {data.inForceVersion !== null ? <Pill tone="success">Version {data.inForceVersion} in use</Pill> : <Pill tone="warning">Not published yet</Pill>}
          </div>
          {(config || data.initialSettings) && <Link href="/admin/fees" className={btn.outline}>{config || data.initialFeeSchedule !== null ? "Kadao fees" : "Set the first fees"}</Link>}
        </CardHeader>
        <p className="mt-3 text-sm text-muted">Time limits and other rules for each service. Open a group, change what you need, then save. Bookings already made keep their old rules.</p>
        {scheduled && <p className="mt-3 text-sm text-muted"><Pill tone="primary">Scheduled</Pill> Version {scheduled.version} starts on {dayText(scheduled.effectiveFrom, true)}.</p>}
        {!config && scheduled && data.canManageServices && <ActivateInitialSettings key={scheduled.version} version={scheduled.version} />}
        {!config && <p role="status" className="mt-4 rounded-input bg-warning-soft p-3 text-sm text-warning">{data.initialSettings ? (data.initialFeeSchedule === null ? "Publish your Kadao fees first. Then come back here." : `Your fees (version ${data.initialFeeSchedule}) are published and waiting for this step. Publish the recommended rules now, or change them below first. You can change every rule later.`) : scheduled ? `Bookings open on ${dayText(scheduled.effectiveFrom, true)}.` : "A Super Admin must publish the first booking rules."}</p>}
        {!config && data.initialSettings && data.initialFeeSchedule !== null && <PublishRecommended today={today} onSave={setSaved} />}
      </Card>

      {!config && services}

      {saved && savedFrom && <Card className="p-5 text-sm sm:px-8">
        <p role="status"><Pill tone={savedFrom > today ? "primary" : "success"}>{savedFrom > today ? "Scheduled" : "Saved"}</Pill> Version {saved.version} {savedFrom > today ? "starts" : "is used"} from {dayText(savedFrom, true)}.</p>
      </Card>}

      {config ? <SettingsEditor key={data.inForceVersion} config={config} initial={false} canEditDeposit={data.canManageServices} today={today} onSave={setSaved} />
        : data.initialSettings && data.initialFeeSchedule !== null && <SettingsEditor key="initial" config={data.initialSettings} initial canEditDeposit today={today} onSave={setSaved} />}

      <Card as="section" aria-labelledby="settings-history" className="overflow-hidden">
        <Collapsible>
        <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 px-5 py-6 text-left sm:px-8">
          <h2 id="settings-history" className="text-lg font-bold">Older and planned versions</h2>
          <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="border-t border-line">
        <div className="divide-y divide-line px-5 sm:hidden">
          {rows.map((version) => <dl key={version.version} className="space-y-2 py-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted">Version</dt><dd className="flex items-center gap-2 font-bold">{version.version} {versionBadge(version)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Starts</dt><dd>{dayText(version.effectiveFrom, true)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="shrink-0 text-muted">Why</dt><dd className="min-w-0 text-right break-words">{version.approvalRef ?? "—"}</dd></div>
          </dl>)}
          {!rows.length && <p className="py-4 text-sm text-muted">{emptyHistory}</p>}
        </div>
        <div className="hidden sm:block">
          <VersionsTable rows={rows} inForceVersion={data.inForceVersion} today={today} complete={status === "Exhausted"} empty={emptyHistory} />
        </div>
        <AdminLoadMore status={status} loadMore={loadMore} label="settings versions" automatic={false} />
        </CollapsibleContent>
        </Collapsible>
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
        <>{version.version} {version.version === inForceVersion ? <Pill tone="success">In use</Pill> : version.effectiveFrom > today ? <Pill tone="primary">Scheduled</Pill> : null}</>
      ),
    }),
    versionCol.accessor("effectiveFrom", { header: "Starts", meta: { className: "whitespace-nowrap tabular-nums" }, cell: ({ getValue }) => dayText(getValue(), true) }),
    versionCol.accessor("approvalRef", { header: "Why", sortUndefined: "last", meta: { className: "whitespace-normal break-words" }, cell: ({ getValue }) => getValue() ?? "—" }),
  ]), [inForceVersion, today]);
  return (
    <DataTable label="Settings versions" data={rows} columns={columns} getRowId={(version) => String(version.version)} complete={complete} empty={empty}
      className="[&_td]:px-5 [&_td]:py-4 [&_th]:px-5 [&_th]:py-3" />
  );
}

function ServiceLaunchControls({ services }: { services: Record<LaunchService, boolean> }) {
  const setAvailability = useMutation(api.admin.setServiceAvailability);
  const { error, pending, run } = useAction();
  const confirm = useConfirm();
  return (
    <Card as="section" aria-labelledby="service-launch" className="p-5 sm:p-8">
      <h2 id="service-launch" className="text-lg font-bold text-ink">What tourists can book</h2>
      <p className="mt-2 text-sm text-muted">A paused service shows “Coming soon” and takes no new bookings. Bookings already made go on as normal.</p>
      <ul className="mt-4 divide-y divide-line">
        {(Object.keys(SERVICE_LABELS) as LaunchService[]).map((service) => (
          <li key={service} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{SERVICE_LABELS[service]}</span>
              <Pill tone={services[service] ? "success" : "warning"}>{services[service] ? "Open" : "Paused"}</Pill>
            </div>
            <Button type="button" variant="outline" disabled={pending} onClick={async () => {
              const open = !services[service];
              const name = SERVICE_LABELS[service].toLowerCase();
              if (await confirm(open
                ? { title: `Open ${name}?`, body: "Tourists can use this service again at once.", confirmLabel: "Open" }
                : { title: `Pause ${name}?`, body: "Tourists see “Coming soon” and cannot make new bookings. Bookings already made go on.", confirmLabel: "Pause", danger: true })) void run(() => setAvailability({ service, enabled: open }));
            }}>
              {services[service] ? "Pause" : "Open"} {SERVICE_LABELS[service].toLowerCase()}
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
  const problemOf = (setting: OpsSetting) => (value(setting).trim() === "" ? "Fill this in." : opsSettingProblem(setting, parsed(setting, value(setting))));
  const wrong = changed.filter((setting) => problemOf(setting));
  const count = `${changed.length} unsaved change${changed.length === 1 ? "" : "s"}`;

  return (
    <div className="min-w-0 space-y-4">
      <form className="min-w-0 space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (pending || wrong.length || (!initial && !changed.length) || !approvalRef.trim()) return;
        void run(async () => {
          const values = Object.fromEntries(changed.map((setting) => [keyOf(setting), parsed(setting, value(setting))]));
          const result = await create({ effectiveFrom, approvalRef, values, initial: initial || undefined });
          onSave({ version: result.version, effectiveFrom });
          setForm({});
          setApprovalRef("");
        });
      }}>
        {SECTIONS.map((section) => {
          const settings = OPS_SETTINGS.filter((setting) => setting.section === section);
          const edited = settings.filter((setting) => changed.includes(setting)).length;
          return (
          <Card as="section" id={sectionId(section)} key={section} className="overflow-hidden">
            <Collapsible>
            <CollapsibleTrigger className="group flex min-h-16 w-full items-center gap-3 px-5 py-4 text-left sm:px-8">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-ink">{section}</span>
                <span className="block truncate text-sm text-muted">{settings.slice(0, 3).map((setting) => setting.label).join(", ")}{settings.length > 3 ? ` and ${settings.length - 3} more` : ""}</span>
              </span>
              {settings.some((setting) => wrong.includes(setting)) ? <Pill tone="danger">Check</Pill> : edited ? <Pill tone="warning">{edited} changed</Pill> : null}
              <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent>
            <div className="grid gap-4 border-t border-line px-5 py-6 sm:grid-cols-2 sm:px-8">
              {settings.map((setting) => (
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
                  {problemOf(setting) ? <span className="text-xs font-normal text-danger">{problemOf(setting)}</span> : <span className="text-xs font-normal text-muted">{setting.hint}{setting.unit !== "time" ? ` From ${setting.min} to ${setting.max}.` : ""}</span>}
                </label>
              ))}
            </div>
            </CollapsibleContent>
            </Collapsible>
          </Card>
          );
        })}

        {changed.length > 0 || initial ? <Card as="section" id="review-save" className="scroll-mt-24 space-y-4 p-5 sm:p-8">
          <CardHeader className="justify-between">
            <h3 className="text-base font-bold text-ink">Check and save</h3>
            <Pill tone={changed.length ? "warning" : "neutral"}>{initial && !changed.length ? "First version" : count}</Pill>
          </CardHeader>
          {changed.length > 0 && <ul aria-label="Pending rule changes" className="divide-y divide-line rounded-input border border-line px-4 text-sm">
            {changed.map((setting) => <li key={keyOf(setting)} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">{setting.label}</span>
              <span className="tabular-nums text-muted"><span className="sr-only">Before </span>{shown(config, setting) || "—"} <span aria-hidden>→</span><span className="sr-only"> after </span> <strong className="text-ink">{value(setting) || "—"}</strong> {UNIT[setting.unit]}</span>
            </li>)}
          </ul>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold text-ink">
              Start date
              <DatePicker required disabled={pending} min={today} value={effectiveFrom} onChange={(day) => setEffectiveFrom(day)} />
              <span className="text-xs font-normal text-muted">Today or later.</span>
            </label>
            <label className="grid gap-1 text-sm font-semibold text-ink">
              Why
              <Input required disabled={pending} maxLength={80} placeholder="e.g. Drivers need more time to answer" value={approvalRef} onChange={(event) => setApprovalRef(event.target.value)} />
              <span className="text-xs font-normal text-muted">Saved in the activity log.</span>
            </label>
          </div>
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button type="submit" disabled={pending || wrong.length > 0 || !approvalRef.trim()}>{pending ? "Saving…" : initial ? "Publish these rules" : "Save changes"}</Button>
            {changed.length > 0 && <Button type="button" variant="outline" disabled={pending} onClick={() => {
              setForm({});
              setApprovalRef("");
              setEffectiveFrom(today);
            }}>Undo changes</Button>}
            {wrong.length > 0 && <p className="text-sm text-danger">Correct: {wrong.map((setting) => setting.label).join(", ")}</p>}
          </div>
        </Card> : null}
      </form>
      {changed.length > 0 && <Card className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-2 p-3">
        <span className="pl-2 text-sm font-semibold text-ink">{count}</span>
        <a className={btn.primary} href="#review-save">Check and save</a>
      </Card>}
    </div>
  );
}
