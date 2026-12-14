"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";
import { manilaDateTime } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Opened = FunctionReturnType<typeof api.chat.readReported>;
const KIND = { ride: "Ride", stay: "Stay", order: "Order", event: "Event" } as const;

/**
 * Booking chats someone reported (decided 2026-12-09). Staff open a chat only from a report; each
 * opening is written to the activity log.
 */
export function ReportedChats() {
  const [status, setStatus] = useState<"open" | "closed">("open");
  const reports = usePaginatedQuery(api.chat.reportsPage, { status }, { initialNumItems: 10 });
  return (
    <Section variant="admin" title="Reported chats" count={status === "open" ? reports.results.length : undefined}
      action={<Select value={status} onValueChange={(v) => setStatus(v as "open" | "closed")}><SelectTrigger aria-label="Show" className="w-auto "><SelectValue /></SelectTrigger><SelectContent><SelectItem value="open">Open</SelectItem><SelectItem value="closed">Closed</SelectItem></SelectContent></Select>}>
      {reports.status === "LoadingFirstPage" ? <p className="text-sm text-muted">Loading…</p> : reports.results.length === 0 ? <p className="text-sm text-muted">No reported chats.</p> : (
        <ul className="space-y-4">{reports.results.map((r) => <ReportRow key={r._id} r={r} />)}</ul>
      )}
      <AdminLoadMore status={reports.status} loadMore={reports.loadMore} label="Show more reports" />
    </Section>
  );
}

type Row = FunctionReturnType<typeof api.chat.reportsPage>["page"][number];

function ReportRow({ r }: { r: Row }) {
  const read = useMutation(api.chat.readReported);
  const close = useMutation(api.chat.closeReport);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [resolution, setResolution] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn().catch((e: unknown) => setError(errorText(e))).finally(() => setBusy(false));
  };
  return (
    <li className="space-y-3 rounded-2xl border border-line p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone="primary">{KIND[r.kind]}</Pill>
        <span className="font-bold text-ink">{r.title}</span>
        <span className="text-muted">· reported by {r.reporter}, {manilaDateTime(r.at)}</span>
      </div>
      <p className="rounded-xl bg-cream p-3">Reason: {r.reason}</p>
      {r.resolution ? <p className="text-muted">Closed: {r.resolution}</p> : null}
      {error ? <Alert>{error}</Alert> : null}
      {opened ? (
        <ol className="max-h-80 space-y-2 overflow-y-auto rounded-xl border border-line p-3" aria-label="Chat messages">
          {opened.messages.length === 0 ? <li className="text-muted">No messages left (older than 90 days are deleted).</li> : null}
          {opened.messages.map((m) => (
            <li key={m._id}>
              <span className="font-semibold">{m.from}{m.reporter ? " · reporter" : ""}</span> <span className="text-xs text-muted">{manilaDateTime(m.at)}</span>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
            </li>
          ))}
        </ol>
      ) : (
        <Button type="button" variant="outline" disabled={busy} onClick={() => run(async () => setOpened(await read({ reportId: r._id as Id<"chatReports"> })))}>Open chat (logged)</Button>
      )}
      {r.resolution === null ? (
        <div className="flex flex-wrap gap-2">
          <Input className="min-w-64 flex-1" maxLength={500} value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="What you did (e.g. warned the driver)" aria-label="Resolution" />
          <Button type="button" disabled={busy || resolution.trim().length < 3} onClick={() => run(() => close({ reportId: r._id as Id<"chatReports">, resolution }))}>Close report</Button>
        </div>
      ) : null}
    </li>
  );
}
