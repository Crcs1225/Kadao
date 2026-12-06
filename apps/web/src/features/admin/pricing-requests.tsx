"use client";

import { api } from "@kadao/backend/api";
import { usePaginatedQuery } from "convex/react";
import { Section } from "@/components/ui/console-ui";
import { manilaDateTime } from "@/lib/format";
import { AdminLoadMore } from "./admin-pagination";

export function PricingRequests() {
  const { results, status, loadMore } = usePaginatedQuery(api.lgu.pricingRequests, {}, { initialNumItems: 10 });
  return <Section variant="admin" title="LGU pricing change requests">
    {results.length ? <ul className="divide-y divide-line">
      {results.map((request) => <li className="space-y-1 py-3" key={request._id}>
        <p className="text-sm font-semibold">{request.kind === "fare" ? "Fare table" : "Fee schedule"} v{request.version} {request.revision !== undefined && ` revision ${request.revision}`} <span className="font-normal text-muted">({manilaDateTime(request._creationTime)})</span></p>
        <p className="whitespace-pre-wrap break-words text-sm text-muted">{request.note}</p>
      </li>)}
    </ul> : <p role="status" className="text-sm text-muted">{status === "LoadingFirstPage" ? "Loading change requests..." : "No pricing change requests yet."}</p>}
    <AdminLoadMore status={status} loadMore={loadMore} label="change requests" automatic={false} />
  </Section>;
}
