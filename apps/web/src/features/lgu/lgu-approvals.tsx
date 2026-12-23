"use client";

import { api } from "@kadao/backend/api";
import { SHOWN_FEES, dayText, formatFee } from "@kadao/core";
import { useMutation, usePaginatedQuery } from "convex/react";
import { useState } from "react";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { AdminLoadMore } from "@/features/admin/admin-pagination";
import { PricingRequests } from "@/features/admin/pricing-requests";
import { useAction } from "@/features/admin/use-action";
import { manilaToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function LguApprovals() {
  const fees = usePaginatedQuery(api.fees.history, {}, { initialNumItems: 10 });
  return <>
    <Section title="Kadao's fees">
      {fees.results.map((row) => <PricingVersion key={row.version} version={row.version} effectiveFrom={row.effectiveFrom} published={row.status === "approved"} inactive={row.status === "rejected"}>
        <dl className="space-y-1 text-sm">
          {SHOWN_FEES.map((f) => <div key={f.key} className="flex justify-between gap-2">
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

function PricingVersion({ version, effectiveFrom, published, inactive, children }: {
  version: number;
  effectiveFrom: string;
  published: boolean;
  inactive?: boolean;
  children: React.ReactNode;
}) {
  const request = useMutation(api.lgu.requestPricingChange);
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const label = inactive ? "Closed draft" : published ? effectiveFrom > manilaToday() ? "Scheduled" : "Published" : "Draft";
  return <div className="mt-3 space-y-3 rounded-card border border-line p-4">
    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">v{version}</h3><Pill>{label}</Pill><span className="text-sm text-muted">From {dayText(effectiveFrom, true)}</span></div>
    {children}
    {!open ? <Button type="button" variant="outline" onClick={() => setOpen(true)}>Request a change</Button> : (
      <form className="space-y-2" onSubmit={async (event) => {
        event.preventDefault();
        if (!pending && await run(() => request({ kind: "fee", version, note }))) {
          setOpen(false);
          setNote("");
        }
      }}>
        <label className="block text-sm font-semibold">Requested correction
          <Textarea required minLength={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || note.trim().length < 3}>Send request</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </form>
    )}
  </div>;
}
