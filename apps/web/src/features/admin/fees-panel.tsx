"use client";

import Link from "next/link";
import { api } from "@kadao/backend/api";
import { FEE_SETTINGS, SHOWN_FEES, feeProblems, formatFee, type FeeSetting, type FeeValues } from "@kadao/core";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { PageLoading } from "@/components/ui/loading";
import { manilaToday } from "@/lib/format";

import { PricingRequests } from "./pricing-requests";
import { SetupSteps } from "./setup-steps";
import { AdminLoadMore } from "./admin-pagination";
import { toCentavos } from "./money-input";
import { useAction } from "./use-action";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** The fees as people think of them: by service, not one long list. */
const GROUPS: { title: string; keys: FeeSetting["key"][] }[] = [
  { title: "Rides", keys: ["bookingFee", "driverShareOfBookingFee", "rideCommissionBps"] },
  { title: "Stays", keys: ["stayFee", "stayFeeBps"] },
  { title: "Restaurants and events", keys: ["restaurantOrderFee", "restaurantOrderFeeBps", "eventFee", "eventFeeBps"] },
  { title: "Guides", keys: ["guideFee", "guideFeeBps"] },
  { title: "Payment provider", keys: ["gatewayFeeBps", "gatewayFixedFee"] },
];
const groupsOf = (all: readonly FeeSetting[]) => GROUPS.map((g) => ({ title: g.title, fees: g.keys.flatMap((key) => all.filter((f) => f.key === key)) }));

function FeeList({ fees }: { fees: FeeValues }) {
  return (
    <>
      {SHOWN_FEES.every((f) => !fees[f.key]) && <p className="mb-4 rounded-input bg-success-soft p-3 text-sm text-ink">All fees are ₱0: customers pay no Kadao fee, and Kadao keeps nothing from a booking.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {groupsOf(SHOWN_FEES).map((group) => (
          <div key={group.title} className="rounded-card border border-line p-4">
            <h3 className="mb-2 font-bold text-ink">{group.title}</h3>
            <dl className="divide-y divide-line text-sm">
              {group.fees.map((f) => (
                <div key={f.key} className="flex items-baseline justify-between gap-3 py-2">
                  <dt className="text-muted">{f.label}</dt><dd className="shrink-0 font-bold tabular-nums text-ink">{formatFee(f, fees[f.key])}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}

/** "2026-12-14" as "Dec 14, 2026". */
const dayLabel = (day: string) => new Date(day).toLocaleDateString("en-PH", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

type FeeVersion = { version: number; status: "pending" | "approved" | "rejected"; effectiveFrom: string; note: string | null };

/** What a version is doing now, in words an admin can act on. "Approved" alone hid that nothing used it. */
export function feeStatus(v: FeeVersion, publishedVersion: number | null, inUse: boolean, today: string): { label: string; tone: "success" | "warning" | "primary" | "neutral" } {
  if (v.status === "pending") return { label: "Draft, not published", tone: "warning" };
  if (v.status === "rejected") return { label: v.note === "Withdrawn by Kadao" ? "Withdrawn" : "Sent back", tone: "neutral" };
  if (v.effectiveFrom > today) return { label: `Starts ${dayLabel(v.effectiveFrom)}`, tone: "primary" };
  if (v.version !== publishedVersion) return { label: "Replaced", tone: "neutral" };
  return inUse ? { label: "In use now", tone: "success" } : { label: "Published, not in use yet", tone: "warning" };
}

/**
 * Kadao's own fees per service (decided 2026-12-01). The super admin drafts new fees with a reason;
 * a Super Admin publishes them in this console.
 */
export function FeesPanel() {
  const data = useQuery(api.fees.adminSummary, {});
  const { results: versions, status, loadMore } = usePaginatedQuery(api.fees.history, {}, { initialNumItems: 10 });
  const [editing, setEditing] = useState(false);
  if (data === undefined) return <PageLoading />;
  const { inForce, published, pendingVersion } = data;
  const today = manilaToday();
  const now = inForce?.fees ?? published?.fees ?? null;
  const canDraft = data.canPropose && pendingVersion === null;

  return (
    <div className="space-y-6">
      <SetupSteps here="fees" />

      {now && <Section variant="admin" title={inForce ? "Fees in use now" : "Your published fees"}
        action={canDraft && !editing ? <Button type="button" variant="outline" onClick={() => setEditing(true)}>Change fees</Button> : undefined}>
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          <Pill tone={inForce ? "success" : "warning"}>{inForce ? "In use" : "Not in use yet"}</Pill>
          {inForce ? <>{inForce.version !== null ? `Version ${inForce.version}.` : "Saved with the first settings."} New bookings use these. Bookings already made keep the fee they were quoted.</>
            : <>Version {published!.version} is saved and published. Nothing is wrong with it: bookings start using it as soon as Operations settings are published. <Link href="/admin/settings" className="font-bold text-primary underline underline-offset-4">Publish settings</Link></>}
        </p>
        <FeeList fees={now} />
      </Section>}

      {!data.canPropose ? <p className="text-sm text-muted">Admins can draft fees. Only a Super Admin can publish them.</p>
        : pendingVersion !== null ? <PendingDraft version={pendingVersion} canPublish={data.canApprove} draft={data.pending} />
        : !now || editing ? <DraftForm current={now} onClose={now ? () => setEditing(false) : undefined} /> : null}

      <Section variant="admin" title="Past and upcoming versions" count={versions.length}>
        {versions.length === 0 ? <p className="text-sm text-muted" role="status">{status === "LoadingFirstPage" ? "Loading fee history..." : "No fees saved yet."}</p> : (
          <ul className="divide-y divide-line">
            {versions.map((v) => {
              const state = feeStatus(v, published?.version ?? null, inForce !== null, today);
              return (
                <li key={v.version} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">Version {v.version}</span>
                    <Pill tone={state.tone}>{state.label}</Pill>
                    <span className="text-sm text-muted">From {dayLabel(v.effectiveFrom)} · by {v.proposedBy}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted">Reason: {v.reason}</p>
                  {v.note && v.note !== "Withdrawn by Kadao" ? <p className="mt-1 text-sm text-muted">{v.status === "approved" ? "Reference" : "Note"}: {v.note}</p> : null}
                  <details className="mt-2 text-sm">
                    <summary className="min-h-8 cursor-pointer font-semibold text-primary">Show the amounts</summary>
                    <div className="mt-3"><FeeList fees={v.fees} /></div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
        <AdminLoadMore status={status} loadMore={loadMore} label="fee versions" automatic={false} />
      </Section>
      <PricingRequests variant="admin" />
    </div>
  );
}

function PendingDraft({ version, canPublish, draft }: { version: number; canPublish: boolean; draft: { fees: FeeValues; effectiveFrom: string } | null }) {
  const publish = useMutation(api.fees.approve);
  const withdraw = useMutation(api.fees.withdraw);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  return (
    <Section variant="admin" title={`Draft version ${version}: not published yet`}>
      <p className="mb-4 text-sm text-muted">{canPublish ? "Check the amounts, then publish. Nothing changes for customers until you do." : "A Super Admin still has to publish this draft. Nothing changes for customers until then."}{draft ? ` Planned start: ${dayLabel(draft.effectiveFrom)}.` : ""}</p>
      {draft && <FeeList fees={draft.fees} />}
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

function DraftForm({ current, onClose }: { current: FeeValues | null; onClose?: () => void }) {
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
    <Section variant="admin" title={current ? "Change the fees" : "Set your first fees"}>
      <p className="mb-4 text-sm text-muted">Saving makes a draft. You check it and publish it in the next step.</p>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (pending || !complete || !changed || Object.keys(problems).length || reason.trim().length < 5) return;
        void run(async () => {
          await propose({ effectiveFrom, fees, reason });
          setReason("");
          onClose?.();
        });
      }}>
        {groupsOf(SHOWN_FEES).map((group) => (
          <fieldset key={group.title} className="rounded-card border border-line p-4">
            <legend className="px-1 font-bold text-ink">{group.title}</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.fees.map((f) => (
                <label key={f.key} className="grid gap-1 text-sm font-semibold text-ink">
                  {f.label} ({f.unit === "percent" ? "%" : "₱"})
                  <Input type="number" min="0" max={f.max} step="0.01" required value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                  <span className={`text-xs font-normal ${problems[f.key] ? "text-danger" : "text-muted"}`}>{problems[f.key] ?? (current ? `${f.hint} Now ${formatFee(f, current[f.key])}.` : f.hint)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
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
          {pending ? "Saving…" : "Save draft"}
        </Button>
        {onClose ? <Button type="button" variant="outline" className="ml-2" disabled={pending} onClick={onClose}>Cancel</Button> : null}
        {current && !changed ? <p className="text-sm text-muted">Change at least one amount to save.</p> : null}
      </form>
    </Section>
  );
}
