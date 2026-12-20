"use client";

import { dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Star } from "lucide-react";
import { useMemo } from "react";
import type { FunctionReturnType } from "convex/server";

import { Card, CardHeader } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { manilaToday } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { ADMIN_PADDING } from "./admin-table";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { StrikeNote } from "./strike-note";
import { cn } from "@/lib/cn";

type Guide = FunctionReturnType<typeof api.adminPartners.guidePage>["page"][number];
const col = dataColumns<Guide>();
const TONE = { pending: "warning", approved: "success", suspended: "danger", rejected: "neutral" } as const;

export function GuidesPanel() {
  const { results: rows, status, loadMore } = usePaginatedQuery(api.adminPartners.guidePage, { onDate: manilaToday() }, { initialNumItems: 10 });
  const setStatus = useMutation(api.adminPartners.setGuideStatus);
  const { error, pending, run } = useAction();
  const columns = useMemo(() => col.columns([
    col.accessor("name", {
      header: "Guide",
      cell: ({ row: { original: guide } }) => <><p className="font-bold">{guide.name}</p><p className="text-xs text-muted">@{guide.username}</p></>,
    }),
    col.accessor((guide) => guide.certificate?.expiresOn ?? "", {
      id: "certificate", header: "LGU certificate",
      cell: ({ row: { original: guide } }) => guide.certificate ? (
        <>
          <p className="font-semibold">{guide.certificate.number}</p>
          <p className={guide.certificateValid ? "text-xs text-muted" : "text-xs text-danger"}>
            {guide.certificateValid ? "Expires" : "Expired"} {dayText(guide.certificate.expiresOn, true)}
          </p>
          {guide.certificateUnchecked ? <p className="text-xs font-semibold text-warning">Not checked yet</p> : null}
        </>
      ) : <span className="text-muted">No certificate</span>,
    }),
    col.accessor("status", { header: "Status", cell: ({ getValue }) => <Pill tone={TONE[getValue()]}><span className="capitalize">{getValue()}</span></Pill> }),
    col.accessor("rating", {
      header: "Rating", sortUndefined: "last",
      cell: ({ row: { original: guide } }) => (
        <>
          {guide.ratingCount > 0 ? (
            <span className="flex items-center gap-1.5 font-semibold"><Star aria-hidden="true" size={14} className="text-warning" />{guide.rating.toFixed(1)}</span>
          ) : <span className="text-xs text-muted">Unrated</span>}
          <p className="text-xs text-muted">{guide.toursServed} {guide.toursServed === 1 ? "tour" : "tours"}</p>
          <StrikeNote partner={guide} partnerId={guide._id} name={guide.name} />
        </>
      ),
    }),
    col.display({
      id: "actions", header: "Actions", meta: { align: "right" },
      cell: ({ row: { original: guide } }) => (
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
      ),
    }),
  ]), [pending, run, setStatus]);

  return (
    <Card as="section" aria-labelledby="guide-directory" className="overflow-hidden rounded-[2.5rem]">
      <div className="space-y-2 border-b border-line px-5 py-6 sm:px-8">
        <CardHeader className="justify-between">
          <h2 id="guide-directory" className="text-lg font-bold">Guide directory</h2>
        </CardHeader>
        <p className="text-sm text-muted">Approved guides appear to tourists, with or without an LGU certificate. If a guide sent one, check the number and expiry with the LGU tourism office: approving also confirms it. It counts toward the Kadao Trusted badge.</p>
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <DataTable label="Guide directory" data={status === "LoadingFirstPage" ? undefined : rows} columns={columns} getRowId={(guide) => guide._id} complete={status === "Exhausted"}
        loadingText="Loading guides…" empty="No guides yet." className={cn("min-w-[42rem]", ADMIN_PADDING)} />
      <AdminLoadMore status={status} loadMore={loadMore} label="guides" />
    </Card>
  );
}
