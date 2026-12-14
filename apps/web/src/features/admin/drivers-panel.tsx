"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Search, UserCheck } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Alert, Pill } from "@/components/ui/console-ui";

import { Card } from "@/components/ui/card";
import { DashboardHeading } from "@/components/ui/dashboard";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { CreateDriverForm } from "./create-driver-form";
import { useAction } from "./use-action";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";

const PAPERS = {
  valid: { tone: "success", label: "Papers valid" }, expiring: { tone: "warning", label: "Expiring soon" },
  expired: { tone: "danger", label: "Expired: no offers" }, missing: { tone: "neutral", label: "Add expiry dates" },
} as const;

const DRIVER_TONE = { pending: "warning", approved: "success", suspended: "danger", rejected: "neutral" } as const;

const FILTERS = ["all", "pending", "approved", "suspended", "rejected"] as const;

export function DriversPanel() {
  const setStatus = useMutation(api.adminDrivers.setDriverStatus);
  const { error, pending, run } = useAction();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.adminDrivers.driverPage, {
    status: filter === "all" ? undefined : filter,
    search: search.trim() || undefined,
  }, { initialNumItems: 10 });

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Driver verification queue">
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title="Driver Verification Queue" icon={<UserCheck className="text-primary" aria-hidden="true" />} />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Choices value={String(filter)} className="flex flex-wrap gap-2" aria-label="Verification status filters">
            {FILTERS.map((status) => (
              <Choice plain key={status} value={String(status)} onClick={() => setFilter(status)} className={`min-h-10 capitalize rounded-full px-3 text-sm font-bold transition ${filter === status ? "bg-primary text-white" : "bg-primary-soft text-ink hover:bg-primary/20"}`}>
                {status}
              </Choice>
            ))}
          </Choices>
          <label className="relative w-full sm:w-64">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search drivers" placeholder="Search drivers..." className="w-full rounded-full bg-slate-100 py-2 pr-4 pl-10 text-sm text-ink" />
          </label>
        </div>
        {error ? <Alert>{error}</Alert> : null}
        <CreateDriverForm />
      </div>
      <AdminTable label="Driver records" className="min-w-[52rem]">
        <TableHeader className={adminTableHeader}>
          <TableRow>
            <TableHead scope="col" className="px-5 py-4 sm:px-8">Driver</TableHead>
            <TableHead scope="col" className="px-4 py-4">License / plate</TableHead>
            <TableHead scope="col" className="px-4 py-4">Papers</TableHead>
            <TableHead scope="col" className="px-4 py-4">Status</TableHead>
            <TableHead scope="col" className="px-4 py-4">Rating</TableHead>
            <TableHead scope="col" className="px-5 py-4 text-right sm:px-8">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={adminTableRows}>
          {rows?.map((d) => (
            <TableRow key={d._id} className="hover:bg-slate-50">
              <TableCell className="px-5 py-4 sm:px-8">
                <b>{d.name}</b> <span className="text-xs text-muted">@{d.username}</span>
                {!d.hasSmartphone ? <span className="ml-1 text-xs text-warning">· no smartphone</span> : null}
              </TableCell>
              <TableCell className="px-4 py-4">
                <span className="whitespace-nowrap">{d.licenseNo}</span> · <span className="whitespace-nowrap">{d.plate}</span>
              </TableCell>
              <TableCell className="px-4 py-4"><PapersCell driverId={d._id} papers={d.papers} state={d.papersState} /></TableCell>
              <TableCell className="px-4 py-4">
                <Pill tone={DRIVER_TONE[d.status]}>{d.status}</Pill>
              </TableCell>
              <TableCell className="px-4 py-4">{d.tripCount > 0 ? `${d.rating.toFixed(1)} ★ · ${d.tripCount} trips` : "—"}</TableCell>
              <TableCell className="space-x-2 whitespace-nowrap px-5 py-4 text-right sm:px-8">
                {d.status !== "approved" ? (
                  <Button disabled={pending} onClick={() => void run(() => setStatus({ driverId: d._id, status: "approved" }))}>
                    {d.status === "suspended" ? "Reinstate" : "Approve"}
                  </Button>
                ) : null}
                {d.status === "pending" ? (
                  <Button disabled={pending} variant="outline" onClick={() => void run(() => setStatus({ driverId: d._id, status: "rejected" }))}>
                    Reject
                  </Button>
                ) : null}
                {d.status === "approved" ? (
                  <Button disabled={pending} variant="outline" onClick={() => void run(() => setStatus({ driverId: d._id, status: "suspended" }))}>
                    Suspend
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
          {!rows.length ? <TableRow><TableCell colSpan={6} className="px-5 py-8 text-muted sm:px-8">{pageStatus === "LoadingFirstPage" ? "Loading driver records?" : pageStatus === "Exhausted" ? "No matching drivers." : "No matches in the records checked so far."}</TableCell></TableRow> : null}
        </TableBody>
      </AdminTable>
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="driver records" searching={Boolean(search.trim())} />
    </Card>
  );
}

/** R-07: license and OR/CR expiry dates, recorded after checking the papers in person. */
function PapersCell({ driverId, papers, state }: { driverId: Id<"drivers">; papers: { licenseExpiresOn: string; registrationExpiresOn: string } | null; state: keyof typeof PAPERS }) {
  const save = useMutation(api.adminDrivers.setDriverPapers);
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [license, setLicense] = useState(papers?.licenseExpiresOn ?? "");
  const [registration, setRegistration] = useState(papers?.registrationExpiresOn ?? "");
  if (!open) {
    return (
      <div className="space-y-1">
        <Pill tone={PAPERS[state].tone}>{PAPERS[state].label}</Pill>
        {papers ? <p className="text-xs text-muted">License {papers.licenseExpiresOn} · OR/CR {papers.registrationExpiresOn}</p> : null}
        <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline text-xs text-primary" onClick={() => setOpen(true)}>{papers ? "Update dates" : "Add dates"}</Button>
      </div>
    );
  }
  return (
    <form className="grid gap-2" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => { await save({ driverId, licenseExpiresOn: license, registrationExpiresOn: registration }); setOpen(false); });
    }}>
      <label className="text-xs font-semibold">License expires<DatePicker required className="h-9" value={license} onChange={(day) => setLicense(day)} /></label>
      <label className="text-xs font-semibold">OR/CR expires<DatePicker required className="h-9" value={registration} onChange={(day) => setRegistration(day)} /></label>
      {error ? <Alert>{error}</Alert> : null}
      <span className="flex gap-2">
        <Button type="submit" disabled={pending}>Save</Button>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
      </span>
    </form>
  );
}
