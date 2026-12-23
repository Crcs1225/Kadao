"use client";

import { clockLabel, countOf, dayText, MISSED_SCAN_WARNING } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { manilaToday, pesoExact } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { ADMIN_PADDING } from "./admin-table";
import { useAction } from "./use-action";

type Tour = FunctionReturnType<typeof api.checkIns.unscannedTourQueue>[number];
type Outcome = "happened" | "guide_absent" | "tourist_absent";
const col = dataColumns<Tour>();

function Person({ name, phone, who }: { name: string; phone: string | null; who: string }) {
  return (
    <>
      <p className="font-semibold text-ink">{name}</p>
      {phone ? <a href={`tel:${phone.replace(/\s/g, "")}`} className="text-xs font-semibold text-primary hover:underline">Call the {who}</a> : <p className="text-xs text-muted">No phone</p>}
    </>
  );
}

/** Guided tours whose day passed without a scan (decided 2026-12-23): ask both what happened, then close the tour. */
export function UnscannedTours() {
  const [today] = useState(() => manilaToday());
  const rows = useQuery(api.checkIns.unscannedTourQueue, { today });
  const [closing, setClosing] = useState<Tour | null>(null);
  const columns = useMemo(() => col.columns([
    col.accessor((r) => r.tourist.name, { id: "tourist", header: "Tourist", cell: ({ row: { original: r } }) => <Person {...r.tourist} who="tourist" /> }),
    col.accessor((r) => r.guide.name, {
      id: "guide", header: "Guide",
      cell: ({ row: { original: r } }) => <><Person name={r.guide.name} phone={r.guide.phone} who="guide" />{r.guide.missedScans > 0 ? <p className="mt-1"><Pill tone="warning">{countOf(r.guide.missedScans, "missed scan")} before</Pill></p> : null}</>,
    }),
    col.accessor("date", {
      header: "Tour",
      cell: ({ row: { original: r } }) => <><p className="font-semibold text-ink">{dayText(r.date)}</p><p className="text-xs text-muted">{clockLabel(r.startTime)} · {countOf(r.groupSize, "guest")}{r.feePaid ? ` · fee ${pesoExact(r.feePaid)} held` : ""}</p></>,
    }),
    col.display({ id: "action", header: "Decision", meta: { align: "right" }, cell: ({ row: { original: r } }) => <Button type="button" onClick={() => setClosing(r)}>Close tour</Button> }),
  ]), []);
  return (
    <section aria-label="Tours never scanned in" className="border-t border-line">
      <h3 className="px-5 pt-5 font-bold text-ink sm:px-8">Guided tours</h3>
      <p className="px-5 pt-1 text-sm text-muted sm:px-8">The tour&apos;s day passed, but the guide never scanned the tourist in. Ask both what happened, then close it.</p>
      <DataTable label="Tours never scanned in" data={rows} columns={columns} getRowId={(r) => r._id} complete
        className={cn("min-w-[48rem]", ADMIN_PADDING)} rowClassName={() => "align-top"} loadingText="Loading tours…" empty="Every tour that ended was scanned in." />
      {closing ? <CloseDialog r={closing} onClose={() => setClosing(null)} /> : null}
    </section>
  );
}

function CloseDialog({ r, onClose }: { r: Tour; onClose: () => void }) {
  const close = useMutation(api.checkIns.closeUnscannedTour);
  const { error, pending, run } = useAction();
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [note, setNote] = useState("");
  const options: { id: Outcome; label: string; hint: string }[] = [
    { id: "happened", label: "The tour took place", hint: `The tourist can review the guide. The guide is reminded to scan, and warned after ${MISSED_SCAN_WARNING} missed scans.` },
    { id: "guide_absent", label: "The guide did not come", hint: `${r.feePaid ? "Kadao's fee goes back to the tourist. " : ""}It counts on the guide's record.` },
    { id: "tourist_absent", label: "The tourist did not come", hint: `${r.feePaid ? "Kadao's fee is not refunded. " : ""}It does not count on the guide's record.` },
  ];
  const submit = async () => {
    if (outcome && await run(() => close({ guideBookingId: r._id, outcome, note }))) onClose();
  };
  return (
    <AdminDialog title={`Close the tour of ${r.tourist.name}`} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        <RadioGroup value={outcome} onValueChange={(next) => setOutcome(next as Outcome)} aria-label="What happened" className="gap-3">
          {options.map((o) => (
            <label key={o.id} className="flex items-start gap-3 text-sm text-ink">
              <RadioGroupItem value={o.id} className="mt-0.5" />
              <span><span className="font-semibold">{o.label}</span><span className="block text-muted">{o.hint}</span></span>
            </label>
          ))}
        </RadioGroup>
        {error ? <Alert>{error}</Alert> : null}
        <label className="block text-sm font-semibold">How you checked
          <Textarea className="mt-1 h-24 py-2" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. The tourist said by phone that the tour went well." />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Back</Button>
          <Button type="button" disabled={pending || !outcome || note.trim().length < 3} onClick={() => void submit()}>{pending ? "Saving…" : "Close tour"}</Button>
        </div>
      </div>
    </AdminDialog>
  );
}
