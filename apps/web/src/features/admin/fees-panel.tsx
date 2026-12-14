"use client";

import Link from "next/link";
import { api } from "@kadao/backend/api";
import { FEE_SETTINGS, SHOWN_FEES, feeProblems, formatFee, type FeeSetting, type FeeValues } from "@kadao/core";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { Alert, btn, Pill, Section } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { manilaToday } from "@/lib/format";

import { PricingRequests } from "./pricing-requests";
import { AdminLoadMore } from "./admin-pagination";
import { toCentavos } from "./money-input";
import { useAction } from "./use-action";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const STATUS = { pending: { label: "Draft", tone: "warning" }, approved: { label: "Approved", tone: "success" }, rejected: { label: "Not approved", tone: "neutral" } } as const;

/**
 * Kadao's own fees per service (decided 2026-12-01). The super admin drafts new fees with a reason;
 * a Super Admin publishes them in this console.
 */
export function FeesPanel() {
  const data = useQuery(api.fees.adminSummary, {});
  const { results: versions, status, loadMore } = usePaginatedQuery(api.fees.history, {}, { initialNumItems: 10 });
  if (data === undefined) return <PageLoading />;
  const inForce = data.inForce;
  const pendingVersion = data.pendingVersion;

  return (
    <div className="space-y-6">
      {!inForce && <Section variant="admin" title="Operations settings required">
        <p className="mb-4 text-sm text-muted">Draft the initial fees below and have a Super Admin publish them. Then publish operations settings before these fees can apply at checkout.</p>
        <Link href="/admin/settings" className={btn.outline}>Open Operations settings</Link>
      </Section>}
      {inForce && <Section variant="admin" title="Kadao fees in force">
        <p className="mb-4 text-sm text-muted">
          {inForce.version !== null ? `Fee schedule v${inForce.version}, published.` : "The fees saved with the first settings (no published schedule yet)."}
          {" "}New bookings use these; bookings already made keep the fee they were quoted.
        </p>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SHOWN_FEES.map((f) => (
            <div key={f.key} className="rounded-card border border-line p-4">
              <dt className="text-xs font-bold uppercase tracking-widest text-muted">{f.label}</dt>
              <dd className="mt-1 text-2xl font-extrabold text-ink">{formatFee(f, inForce.fees[f.key])}</dd>
              <dd className="text-xs text-muted">{f.hint}</dd>
            </div>
          ))}
        </dl>
      </Section>}

      {data.canPropose ? (pendingVersion !== null ? <PendingDraft version={pendingVersion} canPublish={data.canApprove} draft={data.pending} /> : <DraftForm current={inForce?.fees ?? null} />) : (
        <p className="text-sm text-muted">Admins can draft fees. Only a Super Admin can publish them.</p>
      )}

      <Section variant="admin" title="Fee history" count={versions.length}>
        {versions.length === 0 ? <p className="text-sm text-muted" role="status">{status === "LoadingFirstPage" ? "Loading fee history..." : "No fee changes yet."}</p> : (
          <ul className="space-y-3">
            {versions.map((v) => (
              <li key={v.version} className="rounded-card border border-line p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">v{v.version}</span>
                  <Pill tone={STATUS[v.status].tone}>{STATUS[v.status].label}</Pill>
                  <span className="text-sm text-muted">From {v.effectiveFrom} · drafted by {v.proposedBy}{v.decidedBy ? ` · decided by ${v.decidedBy}` : ""}</span>
                </div>
                <p className="mt-2 text-sm">{SHOWN_FEES.map((f) => `${f.label} ${formatFee(f, v.fees[f.key])}`).join(" · ")}</p>
                <p className="mt-1 text-sm text-muted">Reason: {v.reason}</p>
                {v.note ? <p className="mt-1 text-sm text-muted">{v.status === "approved" ? "LGU reference" : "LGU note"}: {v.note}</p> : null}
              </li>
            ))}
          </ul>
        )}
        <AdminLoadMore status={status} loadMore={loadMore} label="fee versions" automatic={false} />
      </Section>
      <PricingRequests />
    </div>
  );
}

function PendingDraft({ version, canPublish, draft }: { version: number; canPublish: boolean; draft: { fees: FeeValues; effectiveFrom: string } | null }) {
  const publish = useMutation(api.fees.approve);
  const withdraw = useMutation(api.fees.withdraw);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  return (
    <Section variant="admin" title={`Fee draft v${version}`}>
      <p className="text-sm text-muted">A Super Admin can publish this draft after reviewing the amounts. LGU change requests are advisory.</p>
      {draft && <dl className="mt-3 space-y-1 text-sm">
        {SHOWN_FEES.map((f) => <div key={f.key} className="flex justify-between gap-2">
          <dt>{f.label}</dt><dd className="font-semibold">{formatFee(f, draft.fees[f.key])}</dd>
        </div>)}
      </dl>}
      {canPublish && draft && <Button className="mt-4 mr-2" type="button" disabled={pending} onClick={async () => {
        if (await confirm({ title: "Publish fee schedule?", body: `Applies to new bookings from ${draft.effectiveFrom}, or today if that date has passed.`, confirmLabel: "Publish fees" })) {
          void run(() => publish({ version }));
        }
      }}>Publish fees</Button>}
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      <Button type="button" variant="outline" className="mt-4" disabled={pending} onClick={async () => {
        if (await confirm({ title: "Withdraw this fee draft?", confirmLabel: "Withdraw draft" })) void run(() => withdraw({ version }));
      }}>{pending ? "Withdrawing…" : "Withdraw draft"}</Button>
    </Section>
  );
}

/** Typed pesos to centavos, or a typed percent to basis points (both two decimals). */
const fromInput = (f: FeeSetting, typed: string) => (f.unit === "percent" ? Math.round(Number(typed) * 100) : toCentavos(typed));

function DraftForm({ current }: { current: FeeValues | null }) {
  const propose = useMutation(api.fees.propose);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(FEE_SETTINGS.map((f) => [f.key, current ? String((current[f.key] ?? 0) / 100) : f.retired ? "0" : ""])));
  const [effectiveFrom, setEffectiveFrom] = useState(manilaToday());
  const [reason, setReason] = useState("");
  const fees = Object.fromEntries(FEE_SETTINGS.map((f) => [f.key, fromInput(f, form[f.key] ?? "")])) as FeeValues;
  const problems = feeProblems(fees);
  const changed = !current || FEE_SETTINGS.some((f) => fees[f.key] !== current[f.key]);
  const complete = FEE_SETTINGS.every(({ key }) => form[key]?.trim());

  return (
    <Section variant="admin" title="Draft new Kadao fees">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (pending || !complete || !changed || Object.keys(problems).length || reason.trim().length < 5) return;
        void run(async () => {
          await propose({ effectiveFrom, fees, reason });
          setReason("");
        });
      }}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SHOWN_FEES.map((f) => (
            <label key={f.key} className="grid gap-1 text-sm font-semibold text-ink">
              {f.label} ({f.unit === "percent" ? "%" : "₱"})
              <Input type="number" min="0" max={f.max} step="0.01" required value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              <span className={`text-xs font-normal ${problems[f.key] ? "text-danger" : "text-muted"}`}>{problems[f.key] ?? (current ? `${f.hint} Now ${formatFee(f, current[f.key])}.` : f.hint)}</span>
            </label>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold text-ink">
            Effective from
            <DatePicker min={manilaToday()} value={effectiveFrom} onChange={(day) => setEffectiveFrom(day)} />
            <span className="text-xs font-normal text-muted">If published later, it applies from the day of publication.</span>
          </label>
          <label className="grid gap-1 text-sm font-semibold text-ink">
            Reason for the pricing change
            <Input placeholder="e.g. Separate fees per service after the pilot review" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </label>
        </div>
        {error ? <Alert>{error}</Alert> : null}
        <Button type="submit" disabled={pending || !complete || !changed || Object.keys(problems).length > 0 || reason.trim().length < 5}>
          {pending ? "Sending…" : "Save fee draft"}
        </Button>
      </form>
    </Section>
  );
}
