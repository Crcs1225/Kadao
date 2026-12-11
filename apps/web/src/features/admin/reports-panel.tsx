"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Camera, Eye, Search, ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { errorText } from "@/lib/errors";
import { manilaDateTime } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { ReportDetailDialog, type AdminReport } from "./report-detail-dialog";
import { Input } from "@/components/ui/input";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";

const statuses = ["all", "open", "resolved"] as const;

export function ReportsPanel({ kind }: { kind: "incident" | "dispute" }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<(typeof statuses)[number]>("all");
  const [selectedId, setSelectedId] = useState<AdminReport["_id"] | null>(null);
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.adminReports.reportPage, {
    kind, status: status === "all" ? undefined : status,
    search: search.trim() || undefined,
  }, { initialNumItems: 10 });
  const title = kind === "dispute" ? "Fare disputes" : "Incident reports";

  return (
    <div className="space-y-4">
    {kind === "incident" && <SosAlerts />}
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

      <AdminTable label={title} className="min-w-[46rem]">
        <TableHeader className={adminTableHeader}>
          <TableRow>
            <TableHead scope="col" className="px-5 py-4 sm:px-8">Report</TableHead>
            <TableHead scope="col" className="px-4 py-4">Driver</TableHead>
            <TableHead scope="col" className="px-4 py-4">Reported</TableHead>
            <TableHead scope="col" className="px-4 py-4">Status</TableHead>
            <TableHead scope="col" className="px-4 py-4">Photos</TableHead>
            <TableHead scope="col" className="px-5 py-4 text-right sm:px-8">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={adminTableRows}>
          {rows?.map((report) => (
            <TableRow key={report._id} className="hover:bg-slate-50">
              <TableCell className="px-5 py-4 sm:px-8">
                <p className="font-bold text-ink">{report.categoryLabel}</p>
                {report.serious ? <Pill tone="danger">Urgent</Pill> : null}
              </TableCell>
              <TableCell className="px-4 py-4"><p className="font-semibold text-ink">{report.driverName || "—"}</p>{report.plate ? <p className="text-xs text-muted">{report.plate}</p> : null}</TableCell>
              <TableCell className="whitespace-nowrap px-4 py-4 text-muted">{manilaDateTime(report._creationTime)}</TableCell>
              <TableCell className="px-4 py-4"><Pill tone={report.status === "open" ? "primary" : "neutral"}>{report.status === "open" ? "Open" : "Resolved"}</Pill></TableCell>
              <TableCell className="px-4 py-4 text-muted">{report.photoUrls.length ? <span className="inline-flex items-center gap-1.5"><Camera size={15} aria-hidden="true" />{report.photoUrls.length}</span> : "—"}</TableCell>
              <TableCell className="px-5 py-4 text-right sm:px-8">
                <Button type="button" aria-haspopup="dialog" variant="soft" className="inline-flex items-center gap-2 whitespace-nowrap" onClick={() => setSelectedId(report._id)} aria-label={`View ${report.categoryLabel} report`}>
                  <Eye size={16} aria-hidden="true" /> View details
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {!rows?.length ? (
            <TableRow><TableCell colSpan={6} className="px-5 py-8 text-sm text-muted sm:px-8">
              {pageStatus === "LoadingFirstPage" ? "Loading reports…" : pageStatus === "Exhausted" ? "No reports match these filters." : "No matches in the records checked so far."}
            </TableCell></TableRow>
          ) : null}
        </TableBody>
      </AdminTable>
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
