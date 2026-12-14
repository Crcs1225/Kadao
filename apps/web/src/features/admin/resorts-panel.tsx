"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import { useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";
import { useAction } from "./use-action";

import { PermitQueue } from "./permit-queue";
import { StayReviewQueue } from "./stay-review-queue";
import { PageLoading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { StrikeNote } from "./strike-note";
import { AddListingButton, ListingActions, OwnerPill, OwnershipFilter, type Ownership } from "./listing-admin";

export function ResortsPanel() {
  const [ownership, setOwnership] = useState<Ownership>("all");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.adminPartners.resortPage,
    { onDate: manilaToday(), ...(ownership === "all" ? {} : { ownership }) }, { initialNumItems: 10 });
  const setPermit = useMutation(api.adminPartners.setResortPermit);
  const { error, pending, run } = useAction();
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  return (
    <div className="space-y-5">
    <PermitQueue />
    <Section variant="admin" title="Stay listings" action={<AddListingButton kind="resort" />}>
      <p className="mb-3 text-sm text-muted">The tier follows the permit: a valid permit on file is Verified (online booking); in process or expired is Permit pending; none is Unverified (inquiry only). A free listing has no owner account: tourists reach the place through its own contacts.</p>
      <div className="mb-3"><OwnershipFilter value={ownership} onChange={setOwnership} /></div>
      {status === "LoadingFirstPage" ? <PageLoading /> : null}
      {status !== "LoadingFirstPage" && !rows.length ? <p className="py-4 text-sm text-muted">{ownership === "free" ? "No free listings." : ownership === "owned" ? "No stays with an owner yet." : "No stays yet."}</p> : null}
      {error ? <Alert>{error}</Alert> : null}
      <ul className="divide-y divide-line">
        {rows?.map((r) => {
          const date = expiry[r._id] ?? r.permit?.expiresOn ?? "";
          return (
            <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-52 flex-1">
                <b>{r.name}</b> <Pill tone={TIER_PILL[r.tier].tone}>{TIER_PILL[r.tier].label}</Pill> <OwnerPill owner={r.owner} />
                <span className="block text-xs capitalize text-muted">{r.stayType}</span>
                <span className="block text-xs text-muted">{r.owner ? `Owner: ${r.owner.name} (${r.owner.username})` : "No owner linked yet"}</span>
                {!!r.promos.length && <ul className="mt-1 space-y-1 text-xs text-muted">
                  {r.promos.map((promo) => <li key={promo.id}>{promo.name} · {promo.flatAmount !== undefined ? `\u20b1${(promo.flatAmount / 100).toLocaleString("en-PH")}` : `${promo.percent}%`} off · {promo.from} to {promo.through}</li>)}
                </ul>}
                <span className="block text-xs text-muted">{r.permit ? `Permit ${r.permit.status === "on_file" ? "on file" : "in process"}${r.permit.expiresOn ? `, expires ${r.permit.expiresOn}` : ""}` : "No permit information"}</span>
                <StrikeNote partner={r} partnerId={r._id} name={r.name} />
              </span>
              <ListingActions kind="resort" id={r._id} name={r.name} owner={r.owner}
                fields={{ name: r.name, stayType: r.stayType, ...r.details }} />
              <DatePicker aria-label={`Permit expiry for ${r.name}`} wrapperClassName="w-40" className="h-8" value={date} onChange={(day) => setExpiry({ ...expiry, [r._id]: day })} />
              <Button disabled={pending || !date} variant="soft" onClick={() => void run(() => setPermit({ resortId: r._id, permit: { status: "on_file", expiresOn: date } }))}>
                Permit on file
              </Button>
              <Button disabled={pending} variant="outline" onClick={() => void run(() => setPermit({ resortId: r._id, permit: { status: "in_process", expiresOn: null } }))}>
                In process
              </Button>
              <Button disabled={pending} variant="outline" onClick={() => void run(() => setPermit({ resortId: r._id, permit: null }))}>
                None
              </Button>
            </li>
          );
        })}
      </ul>
    <AdminLoadMore status={status} loadMore={loadMore} label="resorts" />
    </Section>
    <StayReviewQueue />
    </div>
  );
}
