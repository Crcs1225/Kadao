"use client";

import { api } from "@kadao/backend/api";
import { FEE_SETTINGS, formatFee } from "@kadao/core";
import { useMutation, usePaginatedQuery } from "convex/react";
import { useState } from "react";
import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { AdminLoadMore } from "@/features/admin/admin-pagination";
import { PricingRequests } from "@/features/admin/pricing-requests";
import { useAction } from "@/features/admin/use-action";
import { manilaToday, peso } from "@/lib/format";

export function LguApprovals() {
  const fares = usePaginatedQuery(api.lgu.pricingFares, {}, { initialNumItems: 10 });
  const fees = usePaginatedQuery(api.fees.history, {}, { initialNumItems: 10 });
  return <>
    <Section title="Fare tables">
      <p className="mb-3 text-sm text-muted">Review fares and request corrections. A Super Admin publishes fare tables after recording the official approval reference.</p>
      {fares.results.map((row) => <PricingVersion key={row.version} kind="fare" version={row.version} revision={row.revision} effectiveFrom={row.effectiveFrom} published={Boolean(row.approvalRef)}>
        {row.approvalRef && <p className="mb-2 text-sm text-muted">Official reference {row.approvalRef}</p>}
        <dl className="space-y-1 text-sm">
          {row.entries.map((entry) => <div key={entry.destinationSlug} className="flex justify-between gap-2">
            <dt>{entry.destinationName}</dt><dd className="font-semibold">{peso(entry.fare)}</dd>
          </div>)}
          {row.routes.map((route) => <div key={JSON.stringify([route.from, route.to])} className="flex justify-between gap-2">
            <dt>{route.fromName} to {route.toName}</dt><dd className="font-semibold">{peso(route.fare)}</dd>
          </div>)}
        </dl>
      </PricingVersion>)}
      {!fares.results.length && <p className="text-sm text-muted">{fares.status === "LoadingFirstPage" ? "Loading fare tables..." : "No fare tables yet."}</p>}
      <AdminLoadMore status={fares.status} loadMore={fares.loadMore} label="fare tables" automatic={false} />
    </Section>
    <Section title="Kadao fee schedules">
      {fees.results.map((row) => <PricingVersion key={row.version} kind="fee" version={row.version} effectiveFrom={row.effectiveFrom} published={row.status === "approved"} inactive={row.status === "rejected"}>
        <dl className="space-y-1 text-sm">
          {FEE_SETTINGS.map((f) => <div key={f.key} className="flex justify-between gap-2">
            <dt>{f.label}</dt><dd className="font-semibold">{formatFee(f, row.fees[f.key])}</dd>
          </div>)}
        </dl>
      </PricingVersion>)}
      {!fees.results.length && <p className="text-sm text-muted">{fees.status === "LoadingFirstPage" ? "Loading fee schedules..." : "No fee schedules yet."}</p>}
      <AdminLoadMore status={fees.status} loadMore={fees.loadMore} label="fee schedules" automatic={false} />
    </Section>
    <PricingRequests />
  </>;
}

function PricingVersion({ kind, version, revision, effectiveFrom, published, inactive, children }: {
  kind: "fare" | "fee";
  version: number;
  revision?: number;
  effectiveFrom: string;
  published: boolean;
  inactive?: boolean;
  children: React.ReactNode;
}) {
  const request = useMutation(api.lgu.requestPricingChange);
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [reviewedRevision, setReviewedRevision] = useState(revision);
  const changed = reviewedRevision !== revision;
  const [note, setNote] = useState("");
  const label = inactive ? "Closed draft" : published ? effectiveFrom > manilaToday() ? "Scheduled" : "Published" : "Draft";
  return <div className="mt-3 space-y-3 rounded-card border border-line p-4">
    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">v{version}</h3><Pill>{label}</Pill><span className="text-sm text-muted">From {effectiveFrom}</span></div>
    {children}
    {!open ? <button type="button" className={btn.outline} onClick={() => { setReviewedRevision(revision); setOpen(true); }}>Request a change</button> : (
      <form className="space-y-2" onSubmit={async (event) => {
        event.preventDefault();
        if (!pending && !changed && await run(() => request({ kind, version, ...(reviewedRevision !== undefined ? { revision: reviewedRevision } : {}), note }))) {
          setOpen(false);
          setNote("");
        }
      }}>
        <label className="block text-sm font-semibold">Requested correction
          <textarea required minLength={3} maxLength={500} className={field} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        {changed && <Alert>The fares changed. Review the new amounts before sending your request.</Alert>}
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          {changed ? <button type="button" className={btn.outline} disabled={pending} onClick={() => setReviewedRevision(revision)}>Confirm review of updated fares</button>
            : <button type="submit" className={btn.primary} disabled={pending || note.trim().length < 3}>Send request</button>}
          <button type="button" className={btn.outline} disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
        </div>
      </form>
    )}
  </div>;
}
