"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Search, UserCheck } from "lucide-react";
import { useState } from "react";

import { Alert, btn, field, Pill } from "@/components/ui/console-ui";

import { Card } from "@/components/ui/card";
import { DashboardHeading } from "@/components/ui/dashboard";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { CreateDriverForm } from "./create-driver-form";
import { useAction } from "./use-action";

const PAPERS = {
  valid: { tone: "success", label: "Papers valid" }, expiring: { tone: "warning", label: "Expiring soon" },
  expired: { tone: "danger", label: "Expired: no offers" }, missing: { tone: "neutral", label: "Add expiry dates" },
} as const;

const DRIVER_TONE = { pending: "warning", approved: "success", suspended: "danger", rejected: "neutral" } as const;

const FILTERS = ["all", "pending", "approved", "suspended", "rejected"] as const;

export function DriversPanel() {
  const setStatus = useMutation(api.admin.setDriverStatus);
  const { error, pending, run } = useAction();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const { results: rows, status: pageStatus, loadMore } = usePaginatedQuery(api.admin.driverPage, {
    status: filter === "all" ? undefined : filter,
    search: search.trim() || undefined,
  }, { initialNumItems: 10 });

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Driver verification queue">
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title="Driver Verification Queue" icon={<UserCheck className="text-primary" aria-hidden="true" />} />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2" aria-label="Verification status filters" role="group">
            {FILTERS.map((status) => (
              <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)} className={`min-h-10 capitalize rounded-full px-3 text-sm font-bold transition ${filter === status ? "bg-primary text-white" : "bg-primary-soft text-ink hover:bg-primary/20"}`}>
                {status}
              </button>
            ))}
          </div>
          <label className="relative w-full sm:w-64">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search drivers" placeholder="Search drivers..." className="w-full rounded-full bg-slate-100 py-2 pr-4 pl-10 text-sm text-ink" />
          </label>
        </div>
        {error ? <Alert>{error}</Alert> : null}
        <CreateDriverForm />
      </div>
      <AdminTable label="Driver records" className="min-w-[52rem]">
        <thead className={adminTableHeader}>
          <tr>
            <th scope="col" className="px-5 py-4 sm:px-8">Driver</th>
            <th scope="col" className="px-4 py-4">License / plate</th>
            <th scope="col" className="px-4 py-4">Papers</th>
            <th scope="col" className="px-4 py-4">Status</th>
            <th scope="col" className="px-4 py-4">Rating</th>
            <th scope="col" className="px-5 py-4 text-right sm:px-8">Actions</th>
          </tr>
        </thead>
        <tbody className={adminTableRows}>
          {rows?.map((d) => (
            <tr key={d._id} className="hover:bg-slate-50">
              <td className="px-5 py-4 sm:px-8">
                <b>{d.name}</b> <span className="text-xs text-muted">@{d.username}</span>
                {!d.hasSmartphone ? <span className="ml-1 text-xs text-warning">· no smartphone</span> : null}
              </td>
              <td className="px-4 py-4">
                <span className="whitespace-nowrap">{d.licenseNo}</span> · <span className="whitespace-nowrap">{d.plate}</span>
              </td>
              <td className="px-4 py-4"><PapersCell driverId={d._id} papers={d.papers} state={d.papersState} /></td>
              <td className="px-4 py-4">
                <Pill tone={DRIVER_TONE[d.status]}>{d.status}</Pill>
              </td>
              <td className="px-4 py-4">{d.tripCount > 0 ? `${d.rating.toFixed(1)} ★ · ${d.tripCount} trips` : "—"}</td>
              <td className="space-x-2 whitespace-nowrap px-5 py-4 text-right sm:px-8">
                {d.status !== "approved" ? (
                  <button disabled={pending} className={btn.primary} onClick={() => void run(() => setStatus({ driverId: d._id, status: "approved" }))}>
                    {d.status === "suspended" ? "Reinstate" : "Approve"}
                  </button>
                ) : null}
                {d.status === "pending" ? (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: d._id, status: "rejected" }))}>
                    Reject
                  </button>
                ) : null}
                {d.status === "approved" ? (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: d._id, status: "suspended" }))}>
                    Suspend
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={6} className="px-5 py-8 text-muted sm:px-8">{pageStatus === "LoadingFirstPage" ? "Loading driver records?" : pageStatus === "Exhausted" ? "No matching drivers." : "No matches in the records checked so far."}</td></tr> : null}
        </tbody>
      </AdminTable>
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="driver records" searching={Boolean(search.trim())} />
    </Card>
  );
}

/** R-07: license and OR/CR expiry dates, recorded after checking the papers in person. */
function PapersCell({ driverId, papers, state }: { driverId: Id<"drivers">; papers: { licenseExpiresOn: string; registrationExpiresOn: string } | null; state: keyof typeof PAPERS }) {
  const save = useMutation(api.admin.setDriverPapers);
  const { error, pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [license, setLicense] = useState(papers?.licenseExpiresOn ?? "");
  const [registration, setRegistration] = useState(papers?.registrationExpiresOn ?? "");
  if (!open) {
    return (
      <div className="space-y-1">
        <Pill tone={PAPERS[state].tone}>{PAPERS[state].label}</Pill>
        {papers ? <p className="text-xs text-muted">License {papers.licenseExpiresOn} · OR/CR {papers.registrationExpiresOn}</p> : null}
        <button type="button" className="text-xs font-semibold text-primary underline" onClick={() => setOpen(true)}>{papers ? "Update dates" : "Add dates"}</button>
      </div>
    );
  }
  return (
    <form className="grid gap-2" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => { await save({ driverId, licenseExpiresOn: license, registrationExpiresOn: registration }); setOpen(false); });
    }}>
      <label className="text-xs font-semibold">License expires<input type="date" required className={`${field} h-9`} value={license} onChange={(e) => setLicense(e.target.value)} /></label>
      <label className="text-xs font-semibold">OR/CR expires<input type="date" required className={`${field} h-9`} value={registration} onChange={(e) => setRegistration(e.target.value)} /></label>
      {error ? <Alert>{error}</Alert> : null}
      <span className="flex gap-2">
        <button type="submit" className={btn.primary} disabled={pending}>Save</button>
        <button type="button" className={btn.outline} onClick={() => setOpen(false)}>Cancel</button>
      </span>
    </form>
  );
}
