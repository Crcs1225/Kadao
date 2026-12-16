"use client";

import { dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Star } from "lucide-react";

import { Card, CardHeader } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { manilaToday } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { useAction } from "./use-action";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { StrikeNote } from "./strike-note";

const TONE = { pending: "warning", approved: "success", suspended: "danger", rejected: "neutral" } as const;

export function GuidesPanel() {
  const { results: rows, status, loadMore } = usePaginatedQuery(api.adminPartners.guidePage, { onDate: manilaToday() }, { initialNumItems: 10 });
  const setStatus = useMutation(api.adminPartners.setGuideStatus);
  const { error, pending, run } = useAction();

  return (
    <Card as="section" aria-labelledby="guide-directory" className="overflow-hidden rounded-[2.5rem]">
      <div className="space-y-2 border-b border-line px-5 py-6 sm:px-8">
        <CardHeader className="justify-between">
          <h2 id="guide-directory" className="text-lg font-bold">Guide directory</h2>
        </CardHeader>
        <p className="text-sm text-muted">Approved guides appear to tourists, with or without an LGU certificate. If a guide sent one, check the number and expiry with the LGU tourism office: approving also confirms it, and the LGU-certified badge shows until it expires.</p>
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <AdminTable label="Guide directory" className="min-w-[42rem] [&_td]:px-4 [&_td]:py-4 [&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th]:px-4 [&_th]:py-4 [&_th:first-child]:pl-5 [&_th:last-child]:pr-5 sm:[&_td:first-child]:pl-8 sm:[&_td:last-child]:pr-8 sm:[&_th:first-child]:pl-8 sm:[&_th:last-child]:pr-8">
        <TableHeader className={adminTableHeader}>
          <TableRow>
            <TableHead scope="col">Guide</TableHead>
            <TableHead scope="col">LGU certificate</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Rating</TableHead>
            <TableHead scope="col" className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={adminTableRows}>
          {rows?.map((guide) => (
            <TableRow key={guide._id} className="hover:bg-slate-50">
              <TableCell>
                <p className="font-bold">{guide.name}</p>
                <p className="text-xs text-muted">@{guide.username}</p>
              </TableCell>
              <TableCell>
                {guide.certificate ? (
                  <>
                    <p className="font-semibold">{guide.certificate.number}</p>
                    <p className={guide.certificateValid ? "text-xs text-muted" : "text-xs text-danger"}>
                      {guide.certificateValid ? "Expires" : "Expired"} {dayText(guide.certificate.expiresOn, true)}
                    </p>
                    {guide.certificateUnchecked ? <p className="text-xs font-semibold text-warning">Not checked yet</p> : null}
                  </>
                ) : <span className="text-muted">No certificate</span>}
              </TableCell>
              <TableCell><Pill tone={TONE[guide.status]}><span className="capitalize">{guide.status}</span></Pill></TableCell>
              <TableCell>
                {guide.ratingCount > 0 ? (
                  <span className="flex items-center gap-1.5 font-semibold"><Star aria-hidden="true" size={14} className="text-warning" />{guide.rating.toFixed(1)}</span>
                ) : <span className="text-xs text-muted">Unrated</span>}
                <p className="text-xs text-muted">{guide.toursServed} {guide.toursServed === 1 ? "tour" : "tours"}</p>
                <StrikeNote partner={guide} partnerId={guide._id} name={guide.name} />
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-2 whitespace-nowrap">
                  {guide.status === "pending" || guide.status === "suspended" ? (
                    <Button type="button" disabled={pending}
                      onClick={() => void run(() => setStatus({ guideId: guide._id, status: "approved" }))}>
                      {guide.status === "suspended" ? "Reinstate" : "Approve"}
                    </Button>
                  ) : null}
                  {guide.status === "approved" && guide.certificateUnchecked && guide.certificateValid ? (
                    <Button type="button" disabled={pending} onClick={() => void run(() => setStatus({ guideId: guide._id, status: "approved" }))}>Certificate is right</Button>
                  ) : null}
                  {guide.status === "pending" || guide.status === "approved" ? (
                    <Button type="button" disabled={pending} variant="outline"
                      onClick={() => void run(() => setStatus({ guideId: guide._id, status: guide.status === "pending" ? "rejected" : "suspended" }))}>
                      {guide.status === "pending" ? "Reject" : "Suspend"}
                    </Button>
                  ) : null}
                  {guide.status === "rejected" ? <span aria-label="No actions" className="text-muted">—</span> : null}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {!rows?.length ? (
            <TableRow><TableCell colSpan={5} className="text-muted">{status === "LoadingFirstPage" ? "Loading guides…" : "No guides yet."}</TableCell></TableRow>
          ) : null}
        </TableBody>
      </AdminTable>
      <AdminLoadMore status={status} loadMore={loadMore} label="guides" />
    </Card>
  );
}
