"use client";

import { countOf, dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Search, UserCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { FunctionReturnType } from "convex/server";

import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Pill } from "@/components/ui/console-ui";

import { Card } from "@/components/ui/card";
import { DashboardHeading } from "@/components/ui/dashboard";

import { AdminLoadMore } from "./admin-pagination";
import { ADMIN_PADDING } from "./admin-table";
import { CreateDriverForm } from "./create-driver-form";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";

const PAPERS = {
  valid: { tone: "success", label: "Papers valid" }, expiring: { tone: "warning", label: "Expiring soon" },
  expired: { tone: "danger", label: "Expired: no offers" }, missing: { tone: "neutral", label: "No dates yet" },
} as const;

type Driver = FunctionReturnType<typeof api.adminDrivers.driverPage>["page"][number];
const col = dataColumns<Driver>();
const DRIVER_STATUS = { pending: "To verify", approved: "Approved", suspended: "Suspended", rejected: "Rejected" } as const;
const DRIVER_TONE = { pending: "warning", approved: "success", suspended: "danger", rejected: "neutral" } as const;

const FILTERS = ["all", "pending", "approved", "suspended", "rejected"] as const;

export function DriversPanel() {
  const setStatus = useMutation(api.adminDrivers.setDriverStatus);
  const { error, pending, run } = useAction();
  const confirm = useConfirm();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.adminDrivers.driverPage, {
    status: filter === "all" ? undefined : filter,
    search: search.trim() || undefined,
  }, { initialNumItems: 10 });
  const columns = useMemo(() => col.columns([
    col.accessor("name", {
      header: "Driver",
      cell: ({ row: { original: d } }) => (
        <>
          <b className="block">{d.name}</b><span className="text-xs text-muted">@{d.username}</span>
          {!d.hasSmartphone ? <span className="block text-xs text-warning">No smartphone</span> : null}
        </>
      ),
    }),
    col.accessor("plate", {
      header: "License / plate",
      cell: ({ row: { original: d } }) => <><span className="block whitespace-nowrap">{d.licenseNo}</span><span className="whitespace-nowrap text-xs text-muted">{d.plate}</span></>,
    }),
    col.accessor("papersState", { header: "Papers", meta: { className: "min-w-36 whitespace-normal" }, cell: ({ row: { original: d } }) => <PapersCell driverId={d._id} papers={d.papers} state={d.papersState} /> }),
    col.accessor("status", { header: "Status", cell: ({ getValue }) => <Pill tone={DRIVER_TONE[getValue()]}>{DRIVER_STATUS[getValue()]}</Pill> }),
    col.accessor("rating", { header: "Rating", cell: ({ row: { original: d } }) => d.tripCount > 0 ? <>{d.rating.toFixed(1)} ★<span className="block text-xs text-muted">{countOf(d.tripCount, "trip")}</span></> : "—" }),
    col.display({
      id: "actions", header: "Actions", meta: { align: "right", className: "space-x-2 whitespace-nowrap" },
      cell: ({ row: { original: d } }) => (
        <>
          {d.status !== "approved" ? (
            <Button disabled={pending} onClick={() => void run(() => setStatus({ driverId: d._id, status: "approved" }))}>
              {d.status === "suspended" ? "Reinstate" : "Approve"}
            </Button>
          ) : null}
          {d.status === "pending" ? (
            <Button disabled={pending} variant="outline" onClick={async () => {
              if (await confirm(rejectDriver(d.name))) void run(() => setStatus({ driverId: d._id, status: "rejected" }));
            }}>Reject</Button>
          ) : null}
          {d.status === "approved" ? (
            <Button disabled={pending} variant="outline" onClick={async () => {
              if (await confirm({ title: `Suspend ${d.name}?`, body: "They get no more rides until you press Reinstate.", confirmLabel: "Suspend", danger: true })) void run(() => setStatus({ driverId: d._id, status: "suspended" }));
            }}>Suspend</Button>
          ) : null}
        </>
      ),
    }),
  ]), [pending, run, confirm, setStatus]);

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="All drivers">
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title="All drivers" icon={<UserCheck className="text-primary" aria-hidden="true" />} />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Choices value={String(filter)} className="flex flex-wrap gap-2" aria-label="Verification status filters">
            {FILTERS.map((status) => (
              <Choice plain key={status} value={String(status)} onClick={() => setFilter(status)} className={`min-h-10 rounded-full px-3 text-sm font-bold transition ${filter === status ? "bg-primary text-white" : "bg-primary-soft text-ink hover:bg-primary/20"}`}>
                {status === "all" ? "All" : DRIVER_STATUS[status]}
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
      <DataTable label="Driver records" data={pageStatus === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(d) => d._id}
        complete={pageStatus === "Exhausted"} className={cn("min-w-[52rem]", ADMIN_PADDING)} loadingText="Loading driver records…"
        empty={pageStatus === "Exhausted" ? "No matching drivers." : "No matches in the records checked so far."} />
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="driver records" searching={Boolean(search.trim())} />
    </Card>
  );
}

/** Asked before a driver is turned down, here and on the dashboard. */
export const rejectDriver = (name: string) => ({ title: `Reject ${name}?`, body: "They are told they were not approved. You can still approve them later.", confirmLabel: "Reject", danger: true });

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
        {papers ? <p className="text-xs text-muted">License until {papers.licenseExpiresOn ? dayText(papers.licenseExpiresOn, true) : "not set"} · OR/CR until {papers.registrationExpiresOn ? dayText(papers.registrationExpiresOn, true) : "not set"}</p> : null}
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
