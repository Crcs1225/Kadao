"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { manilaToday, peso } from "@/lib/format";

import { fareCentavos } from "./money-input";
import { adminTableHeader, adminTableRows } from "./admin-table";
import { AdminLoadMore } from "./admin-pagination";
import { useAction } from "./use-action";

export function FaresPanel() {
  const data = useQuery(api.admin.fareTables, { onDate: manilaToday() });
  const createDraft = useMutation(api.admin.createFareDraft);
  const updateDraft = useMutation(api.admin.updateFareDraft);
  const approve = useMutation(api.admin.approveFareTable);
  const { error, pending, run } = useAction();
  const [edits, setEdits] = useState<Record<number, { effectiveFrom: string; fares: Record<string, string>; approvalRef: string }>>({});

  const { results: rows, status, loadMore } = usePaginatedQuery(api.admin.farePage, {}, { initialNumItems: 10 });
  if (!data) return <p className="text-muted">Loading…</p>;
  const inForce = data.tables.find((t) => t.version === data.inForceVersion);
  const hasDraft = data.tables.some((t) => t.approvalRef === null);

  return (
    <div className="space-y-5">
      {error ? <Alert>{error}</Alert> : null}
      <Section variant="admin"
        title="Fare tables"
        action={
          <button
            disabled={pending || hasDraft || !inForce}
            title={hasDraft ? "Finish or approve the open draft first" : undefined}
            className={btn.soft}
            onClick={() => void run(() => createDraft({ effectiveFrom: manilaToday(), entries: inForce!.entries.map((e) => ({ destinationSlug: e.destinationSlug, fare: e.fare })) }))}
          >
            New draft from v{data.inForceVersion}
          </button>
        }
      >
        <p className="mb-4 text-sm text-muted">A draft is never used for quotes. Once approved with the LGU reference, it is in force from its effective date.</p>
        <div className="space-y-4">
          {rows?.map((t) => {
            const draft = t.approvalRef === null;
            const edit = edits[t.version] ?? { effectiveFrom: t.effectiveFrom, fares: Object.fromEntries(t.entries.map((e) => [e.destinationSlug, String(e.fare / 100)])), approvalRef: "" };
            const setEdit = (patch: Partial<typeof edit>) => setEdits({ ...edits, [t.version]: { ...edit, ...patch } });
            const fares = t.entries.map((e) => ({ destinationSlug: e.destinationSlug, fare: fareCentavos(edit.fares[e.destinationSlug]) }));
            const draftEntries = fares.every((f) => f.fare !== null) ? fares.map((f) => ({ destinationSlug: f.destinationSlug, fare: f.fare! })) : null;
            const saveDraft = async () => {
              if (!draftEntries) throw new Error("Enter a fare for every destination.");
              await updateDraft({ version: t.version, effectiveFrom: edit.effectiveFrom, entries: draftEntries });
            };
            return (
              <div key={t.version} className="rounded-card border border-line p-4">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="font-bold">v{t.version}</span>
                  {t.version === data.inForceVersion ? <Pill tone="success">in force today</Pill> : draft ? <Pill tone="warning">draft</Pill> : <Pill>approved</Pill>}
                  <span className="text-sm text-muted">
                    from {t.effectiveFrom} · {t.approvalRef ?? "not approved"}
                  </span>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className={adminTableHeader}><tr><th scope="col" className="px-3 py-3">Destination</th><th scope="col" className="px-3 py-3 text-right">TODA fare</th></tr></thead>
                  <tbody className={adminTableRows}>
                    {t.entries.map((e) => (
                      <tr key={e.destinationSlug}>
                        <td className="py-1.5">{e.destinationName}</td>
                        <td className="w-32 text-right">
                          {draft ? (
                            <input
                              aria-label={`Fare to ${e.destinationName} in pesos`}
                              className={`${field} h-8 text-right`}
                              type="number"
                              min="0"
                              value={edit.fares[e.destinationSlug] ?? ""}
                              onChange={(ev) => setEdit({ fares: { ...edit.fares, [e.destinationSlug]: ev.target.value } })}
                            />
                          ) : (
                            peso(e.fare)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {draft ? (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="grid gap-1 text-xs font-semibold">
                      Effective from
                      <input className={`${field} h-8`} type="date" value={edit.effectiveFrom} onChange={(ev) => setEdit({ effectiveFrom: ev.target.value })} />
                    </label>
                    <button disabled={pending || !draftEntries} className={btn.outline} onClick={() => void run(saveDraft)}>
                      Save draft
                    </button>
                    <label className="grid gap-1 text-xs font-semibold">
                      LGU approval reference
                      <input className={`${field} h-8`} placeholder="e.g. SB Ord. 2026-31" value={edit.approvalRef} onChange={(ev) => setEdit({ approvalRef: ev.target.value })} />
                    </label>
                    <button
                      disabled={pending || !draftEntries || !edit.approvalRef.trim()}
                      className={btn.primary}
                      title="Saves the fares and date shown and approves them, in one step"
                      onClick={() =>
                        // Approve exactly what is on screen, in one transaction.
                        void run(() => approve({ version: t.version, approvalRef: edit.approvalRef, effectiveFrom: edit.effectiveFrom, entries: draftEntries! }))
                      }
                    >
                      Save and mark approved
                    </button>
                  </div>
                ) : null}
                {draft && !draftEntries ? <p className="mt-2 text-xs text-danger">Enter a fare for every destination.</p> : null}
              </div>
            );
          })}
        </div>
      <AdminLoadMore status={status} loadMore={loadMore} label="fare table versions" />
    </Section>
    </div>
  );
}
