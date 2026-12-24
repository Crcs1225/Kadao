"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { BUG_SEVERITIES, BUG_SEVERITY_LABEL, BUG_STATUS_LABEL, BUG_STATUSES, type BugSeverity, type BugStatus } from "@kadao/core";
import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Bug, Camera, Eye, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Choice, Choices } from "@/components/ui/choices";
import { Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { BUG_SEVERITY_TONE, BUG_STATUS_TONE } from "@/features/bug-reports/bug-labels";
import { cn } from "@/lib/cn";
import { manilaDateTime } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { ADMIN_PADDING } from "./admin-table";
import { BugReportDialog } from "./bug-report-dialog";

type BugReport = FunctionReturnType<typeof api.bugReports.list>["page"][number];
const col = dataColumns<BugReport>();

/** Problems testers sent from /report-bug: filter, open one, set its status and answer the tester. */
export function BugReportsPanel() {
  const [status, setStatus] = useState<BugStatus | "all">("new");
  const [severity, setSeverity] = useState<BugSeverity | "all">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<Id<"bugReports"> | null>(null);
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.bugReports.list, {
    status: status === "all" ? undefined : status,
    severity: severity === "all" ? undefined : severity,
    search: search.trim() || undefined,
  }, { initialNumItems: 10 });
  const columns = useMemo(() => col.columns([
    col.accessor("whatHappened", {
      header: "Problem", meta: { className: "max-w-md" },
      cell: ({ row: { original: r } }) => <><p className="line-clamp-2 break-words font-semibold text-ink">{r.whatHappened}</p><p className="text-xs text-muted">{r.reporterName} · {manilaDateTime(r._creationTime)}</p></>,
    }),
    col.accessor("severity", { header: "How bad", cell: ({ getValue }) => <Pill tone={BUG_SEVERITY_TONE[getValue()]}>{BUG_SEVERITY_LABEL[getValue()]}</Pill> }),
    col.accessor("phoneModel", {
      header: "Phone",
      cell: ({ row: { original: r } }) => <><p className="text-ink">{r.phoneModel}</p><p className="text-xs text-muted">{r.appVersion ? `App ${r.appVersion}` : "No app version"}</p></>,
    }),
    col.accessor("photoCount", {
      header: "Screenshots", meta: { className: "text-muted" },
      cell: ({ getValue }) => getValue() ? <span className="inline-flex items-center gap-1.5"><Camera size={15} aria-hidden="true" />{getValue()}</span> : "—",
    }),
    col.accessor("status", { header: "Status", cell: ({ getValue }) => <Pill tone={BUG_STATUS_TONE[getValue()]}>{BUG_STATUS_LABEL[getValue()]}</Pill> }),
    col.display({
      id: "action", header: "Action", meta: { align: "right" },
      cell: ({ row: { original: r } }) => (
        <Button type="button" aria-haspopup="dialog" variant="soft" className="inline-flex items-center gap-2 whitespace-nowrap" onClick={() => setSelectedId(r._id)} aria-label={`Open report: ${r.whatHappened.slice(0, 60)}`}>
          <Eye size={16} aria-hidden="true" /> Open
        </Button>
      ),
    }),
  ]), []);

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Bug reports">
      <div className="space-y-4 border-b border-line px-5 py-6 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DashboardHeading title="Bug reports" icon={<Bug size={21} className="text-primary" aria-hidden="true" />} />
          <label className="relative w-full sm:w-72">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" aria-label="Search bug reports" placeholder="Problem, tester, phone…" value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-full bg-slate-50 pl-10" />
          </label>
        </div>
        <Choices value={status} aria-label="Status">
          <Choice value="all" onClick={() => setStatus("all")}>All</Choice>
          {BUG_STATUSES.map((s) => <Choice key={s} value={s} onClick={() => setStatus(s)}>{BUG_STATUS_LABEL[s]}</Choice>)}
        </Choices>
        <Choices value={severity} aria-label="How bad">
          <Choice value="all" onClick={() => setSeverity("all")}>Any</Choice>
          {BUG_SEVERITIES.map((s) => <Choice key={s} value={s} onClick={() => setSeverity(s)}>{BUG_SEVERITY_LABEL[s]}</Choice>)}
        </Choices>
      </div>
      <DataTable label="Bug reports" data={pageStatus === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(r) => r._id}
        complete={pageStatus === "Exhausted"} className={cn("min-w-[52rem]", ADMIN_PADDING)} loadingText="Loading bug reports…"
        empty={pageStatus === "Exhausted" ? "No bug reports match these filters." : "No matches in the records checked so far."} />
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="bug reports" searching={Boolean(search.trim())} />
      {selectedId ? <BugReportDialog key={selectedId} reportId={selectedId} onClose={() => setSelectedId(null)} /> : null}
    </Card>
  );
}
