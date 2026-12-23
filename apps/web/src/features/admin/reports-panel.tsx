"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Camera, Eye, Search, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import type { FunctionReturnType } from "convex/server";

import { Card } from "@/components/ui/card";
import { Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { errorText } from "@/lib/errors";
import { manilaDateTime } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { WaitingRides } from "./waiting-rides";
import { ADMIN_PADDING } from "./admin-table";
import { ReportDetailDialog, type AdminReport } from "./report-detail-dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";

type Report = FunctionReturnType<typeof api.adminReports.reportPage>["page"][number];
const col = dataColumns<Report>();
const statuses = ["all", "open", "resolved"] as const;

export function ReportsPanel({ kind }: { kind: "incident" | "dispute" }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<(typeof statuses)[number]>("all");
  const [selectedId, setSelectedId] = useState<AdminReport["_id"] | null>(null);
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.adminReports.reportPage, {
    kind, status: status === "all" ? undefined : status,
    search: search.trim() || undefined,
  }, { initialNumItems: 10 });
  const columns = useMemo(() => col.columns([
    col.accessor("categoryLabel", {
      header: "Report",
      cell: ({ row: { original: report } }) => <><p className="font-bold text-ink">{report.categoryLabel}</p>{report.serious ? <Pill tone="danger">Urgent</Pill> : null}</>,
    }),
    col.accessor("driverName", {
      header: "Driver",
      cell: ({ row: { original: report } }) => <><p className="font-semibold text-ink">{report.driverName || "—"}</p>{report.plate ? <p className="text-xs text-muted">{report.plate}</p> : null}</>,
    }),
    col.accessor("_creationTime", { header: "Reported", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ getValue }) => manilaDateTime(getValue()) }),
    col.accessor("status", { header: "Status", cell: ({ getValue }) => <Pill tone={getValue() === "open" ? "primary" : "neutral"}>{getValue() === "open" ? "Open" : "Resolved"}</Pill> }),
    col.accessor((report) => report.photoUrls.length, {
      id: "photos", header: "Photos", meta: { className: "text-muted" },
      cell: ({ getValue }) => getValue() ? <span className="inline-flex items-center gap-1.5"><Camera size={15} aria-hidden="true" />{getValue()}</span> : "—",
    }),
    col.display({
      id: "action", header: "Action", meta: { align: "right" },
      cell: ({ row: { original: report } }) => (
        <Button type="button" aria-haspopup="dialog" variant="soft" className="inline-flex items-center gap-2 whitespace-nowrap" onClick={() => setSelectedId(report._id)} aria-label={`View ${report.categoryLabel} report`}>
          <Eye size={16} aria-hidden="true" /> View details
        </Button>
      ),
    }),
  ]), []);
  const title = kind === "dispute" ? "Fare disputes" : "Incident reports";

  return (
    <div className="space-y-4">
    {kind === "incident" && <SosAlerts />}
    {kind === "incident" && <WaitingRides />}
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label={title}>
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title={title} icon={<ShieldAlert size={21} className="text-danger" aria-hidden="true" />} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Choices value={String(status)} aria-label="Report status" className="flex flex-wrap gap-2">
            {statuses.map((option) => (
              <Choice plain key={option} value={String(option)} onClick={() => setStatus(option)}
                className={`min-h-10 rounded-full px-4 text-sm font-bold capitalize ${status === option ? "bg-primary text-white" : "bg-primary-soft text-ink hover:bg-primary/20"}`}>
                {option}
              </Choice>
            ))}
          </Choices>
          <label className="relative w-full sm:w-72">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" aria-label="Search reports" placeholder="Search reports…" value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="rounded-full bg-slate-50 pl-10" />
          </label>
        </div>
      </div>

      <DataTable label={title} data={pageStatus === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(r) => r._id}
        complete={pageStatus === "Exhausted"} className={cn("min-w-[46rem]", ADMIN_PADDING)} loadingText="Loading reports…"
        empty={pageStatus === "Exhausted" ? "No reports match these filters." : "No matches in the records checked so far."} />
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="reports" searching={Boolean(search.trim())} />
      {selectedId ? <ReportDetailDialog key={selectedId} reportId={selectedId} onClose={() => setSelectedId(null)} /> : null}
    </Card>
    </div>
  );
}


function SosAlerts() {
  const alerts = useQuery(api.adminReports.activeSos, {});
  const acknowledge = useMutation(api.adminReports.acknowledgeSos);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!alerts?.length) return null;
  return <Card as="section" className="space-y-3 p-5" aria-label="Active SOS alerts">
    <DashboardHeading title="Active SOS alerts" icon={<ShieldAlert size={20} className="text-danger" aria-hidden />} />
    <ul className="divide-y divide-line">
      {alerts.map((event) => <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div><p className="font-bold">{event.name}</p><p className="text-sm text-muted">{event.pressedAt ? `Pressed ${manilaDateTime(event.pressedAt)} without signal · received ${manilaDateTime(event.time)}` : manilaDateTime(event.time)}</p>
          {event.lat !== null && event.lng !== null && <p className="text-sm text-muted">Reported coordinates {event.lat.toFixed(5)}, {event.lng.toFixed(5)}</p>}
          {event.phone ? <p className="text-sm"><a className="font-semibold text-primary underline" href={`tel:${event.phone}`}>Call {event.name}: {event.phone}</a></p> : null}
          {event.emergencyContact ? <p className="text-sm"><a className="font-semibold text-danger underline" href={`tel:${event.emergencyContact.phone}`}>Emergency contact: {event.emergencyContact.name}{event.emergencyContact.relationship ? ` (${event.emergencyContact.relationship})` : ""} · {event.emergencyContact.phone}</a></p> : <p className="text-xs text-muted">No emergency contact on the account.</p>}
        </div>
        <Button type="button" variant="outline" disabled={busy} onClick={async () => {
          setBusy(true);
          setError("");
          try { await acknowledge({ id: event.id }); } catch (failure) { setError(errorText(failure)); }
          finally { setBusy(false); }
        }}>Acknowledge</Button>
      </li>)}
    </ul>
    {error && <p role="alert" className="text-danger">{error}</p>}
  </Card>;
}
