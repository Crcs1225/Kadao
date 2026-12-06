"use client";

import { api } from "@kadao/backend/api";
import { FEE_SETTINGS } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { useAction } from "@/features/admin/use-action";
import { peso } from "@/lib/format";
import { useConfirm } from "@/components/ui/confirm-dialog";

/**
 * Decided 2026-12-01: the LGU approves fare tables and Kadao's fees in the app. Each draft shows
 * what changes against today; approving can carry the ordinance or resolution number.
 */
export function LguApprovals() {
  const data = useQuery(api.lgu.approvals, {});
  if (!data || (data.fares.length === 0 && data.fees.length === 0)) return null;
  const now = new Map((data.faresInForce?.entries ?? []).map((e) => [e.destinationSlug, e.fare]));

  return (
    <Section title="Waiting for your approval" count={data.fares.length + data.fees.length}>
      <div className="space-y-4">
        {data.fees.map((f) => (
          <Decision key={`fee-${f.version}`} kind="fees" version={f.version}
            title={`Kadao fees v${f.version} · from ${f.effectiveFrom}`}
            detail={`Drafted by ${f.proposedBy}: ${f.reason}`}>
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-muted"><tr><th className="py-1 text-left">Fee</th><th className="text-right">Now</th><th className="text-right">New</th></tr></thead>
              <tbody className="divide-y divide-line">
                {FEE_SETTINGS.map((s) => {
                  const before = data.feesInForce?.[s.key];
                  const after = f.fees[s.key];
                  return (
                    <tr key={s.key}>
                      <td className="py-1.5">{s.label}</td>
                      <td className="text-right text-muted">{before === undefined ? "No active fee" : peso(before)}</td>
                      <td className={`text-right font-semibold ${after !== before ? "text-primary" : ""}`}>{peso(after)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Decision>
        ))}
        {data.fares.map((t) => (
          <Decision key={`fare-${t.version}`} kind="fares" version={t.version}
            title={`Fare table v${t.version} · from ${t.effectiveFrom}`}
            detail={t.note ? `You sent it back: ${t.note}. Waiting for Kadao to edit it.` : "TODA fares drafted by Kadao."}
            sentBack={t.note !== null}>
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-muted"><tr><th className="py-1 text-left">Destination</th><th className="text-right">Now</th><th className="text-right">New</th></tr></thead>
              <tbody className="divide-y divide-line">
                {t.entries.map((e) => {
                  const before = now.get(e.destinationSlug);
                  return (
                    <tr key={e.destinationSlug}>
                      <td className="py-1.5">{e.destinationName}</td>
                      <td className="text-right text-muted">{before === undefined ? "new" : peso(before)}</td>
                      <td className={`text-right font-semibold ${before !== e.fare ? "text-primary" : ""}`}>{peso(e.fare)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {t.routes.length ? <p className="mt-2 text-xs text-muted">{t.routes.length} other one-way route fare{t.routes.length === 1 ? "" : "s"} included.</p> : null}
          </Decision>
        ))}
      </div>
    </Section>
  );
}

function Decision({ kind, version, title, detail, sentBack = false, children }: {
  kind: "fees" | "fares"; version: number; title: string; detail: string; sentBack?: boolean; children: React.ReactNode;
}) {
  const approveFees = useMutation(api.fees.approve);
  const confirm = useConfirm();
  const rejectFees = useMutation(api.fees.reject);
  const approveFares = useMutation(api.admin.approveFareTable);
  const rejectFares = useMutation(api.admin.rejectFareTable);
  const { error, pending, run } = useAction();
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"idle" | "reject">("idle");

  return (
    <div className="rounded-card border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold">{title}</h3>
        <Pill tone={sentBack ? "neutral" : "warning"}>{sentBack ? "Sent back" : "To approve"}</Pill>
      </div>
      <p className="mt-1 text-sm text-muted">{detail}</p>
      <div className="mt-3">{children}</div>
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      {sentBack ? null : mode === "reject" ? (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="grid min-w-56 flex-1 gap-1 text-sm font-semibold">
            Why are you sending it back?
            <input className={field} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </label>
          <button type="button" className={btn.danger} disabled={pending || note.trim().length < 3} onClick={() => void run(() =>
            kind === "fees" ? rejectFees({ version, note }) : rejectFares({ version, note }))}>Send back</button>
          <button type="button" className={btn.outline} onClick={() => setMode("idle")}>Cancel</button>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="grid min-w-56 flex-1 gap-1 text-sm font-semibold">
            Ordinance or resolution no. (optional)
            <input className={field} placeholder="e.g. SB Res. 2026-50" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} />
          </label>
          <button type="button" className={btn.primary} disabled={pending} onClick={async () => {
            if (!(await confirm({ title: "Approve?", body: "It applies to new bookings from its effective date.", confirmLabel: "Approve" }))) return;
            void run(() => kind === "fees" ? approveFees({ version, resolutionRef: ref || undefined }) : approveFares({ version, approvalRef: ref || undefined }));
          }}>{pending ? "Saving…" : "Approve"}</button>
          <button type="button" className={btn.outline} disabled={pending} onClick={() => setMode("reject")}>Send back</button>
        </div>
      )}
    </div>
  );
}
