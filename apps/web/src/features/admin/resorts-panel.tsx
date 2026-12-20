"use client";

import { dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { DatePicker } from "@/components/ui/date-picker";
import { PageLoading } from "@/components/ui/loading";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { AddListingButton, ListingActions, ListingCard, OwnerFact, OwnerPill, OwnershipFilter, type Ownership } from "./listing-admin";
import { PermitQueue } from "./permit-queue";
import { StayReviewQueue } from "./stay-review-queue";
import { StrikeNote } from "./strike-note";
import { useAction } from "./use-action";

type Permit = { status: "on_file" | "in_process"; expiresOn: string | null } | null;
const peso = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH")}`;
const STAY_TYPE = { resort: "Resort", hotel: "Hotel", transient: "Transient house" } as const;

function permitText(permit: Permit) {
  if (!permit) return <span className="text-muted">None on file</span>;
  if (permit.status === "in_process") return "In process";
  return <>On file{permit.expiresOn ? <span className="block text-xs text-muted">Expires {dayText(permit.expiresOn, true)}</span> : null}</>;
}

export function ResortsPanel() {
  const [ownership, setOwnership] = useState<Ownership>("all");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.adminPartners.resortPage,
    { onDate: manilaToday(), ...(ownership === "all" ? {} : { ownership }) }, { initialNumItems: 10 });
  const [permitFor, setPermitFor] = useState<{ id: Id<"resorts">; name: string; permit: Permit } | null>(null);
  const featured = useQuery(api.adminPartners.featuredStays, {});
  const setStayPinned = useMutation(api.adminPartners.setStayPinned);
  const { error: pinError, pending: pinPending, run: runPin } = useAction();
  const updatePin = (resortId: Id<"resorts">, pinned: boolean) =>
    void runPin(() => setStayPinned({ resortId, pinned }));

  return (
    <div className="space-y-5">
      <PermitQueue />
      <Section variant="admin" title="Featured stays">
        <p className="text-sm text-muted">Pin a listing from its actions menu to feature it on the mobile home screen.</p>
        {pinError ? <Alert>{pinError}</Alert> : null}
        {featured === undefined ? <PageLoading /> : featured.length ? (
          <ol className="mt-3 divide-y divide-line">
            {featured.map((stay) => (
              <li key={stay._id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{stay.name}</span>
                <Button variant="outline" disabled={pinPending} aria-label={`Unpin ${stay.name}`}
                  onClick={() => updatePin(stay._id, false)}>Unpin</Button>
              </li>
            ))}
          </ol>
        ) : <p className="mt-3 text-sm text-muted">No featured stays.</p>}
      </Section>
      <Section variant="admin" title="Stay listings" action={<AddListingButton kind="resort" />}>
        <p className="text-sm text-muted">
          The tier follows the permit: on file and valid is Verified (the blue badge, ranked first), in process or expired is Permit pending, none is Unverified. Guests can book online in every tier.
          A free listing has no owner account; tourists reach the place through its own contacts.
        </p>
        <div className="mt-4"><OwnershipFilter value={ownership} onChange={setOwnership} /></div>
        <div className="-mx-5 mt-4 border-t border-line sm:-mx-8">
          {status === "LoadingFirstPage" ? <div className="p-5"><PageLoading /></div> : null}
          {status !== "LoadingFirstPage" && !rows.length
            ? <p className="px-5 py-8 text-sm text-muted sm:px-8">{ownership === "free" ? "No free listings." : ownership === "owned" ? "No stays with an owner yet." : "No stays yet."}</p>
            : null}
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <ListingCard
                key={r._id}
                title={r.name}
                badges={<><Pill tone={TIER_PILL[r.tier].tone}>{TIER_PILL[r.tier].label}</Pill><OwnerPill owner={r.owner} /></>}
                meta={[STAY_TYPE[r.stayType], r.details.location ? "Map pin set" : "No map pin", r.details.phone || null].filter(Boolean).join(" · ")}
                facts={[
                  { label: "Owner", value: <OwnerFact owner={r.owner} /> },
                  { label: "Permit", value: permitText(r.permit) },
                  {
                    label: "Promos",
                    value: r.promos.length
                      ? <ul className="space-y-0.5">{r.promos.map((p) => <li key={p.id}>{p.name}: {p.flatAmount !== undefined ? peso(p.flatAmount) : `${p.percent}%`} off<span className="block text-xs text-muted">{p.from} to {p.through}</span></li>)}</ul>
                      : <span className="text-muted">None</span>,
                  },
                ]}
                footer={<StrikeNote partner={r} partnerId={r._id} name={r.name} />}
                actions={
                  <ListingActions kind="resort" id={r._id} name={r.name} owner={r.owner}
                    fields={{ name: r.name, stayType: r.stayType, ...r.details }}
                    items={[
                      ...(featured && featured.length < 8 && !pinPending && !featured.some((stay) => stay._id === r._id)
                        ? [{ label: "Pin to mobile home", onSelect: () => updatePin(r._id, true) }] : []),
                      { label: "Set permit", onSelect: () => setPermitFor({ id: r._id, name: r.name, permit: r.permit }) },
                      { label: "Public page", href: `/resorts/${r._id}` },
                    ]} />
                }
              />
            ))}
          </ul>
          <AdminLoadMore status={status} loadMore={loadMore} label="resorts" />
        </div>
      </Section>
      {permitFor ? <PermitDialog key={permitFor.id} {...permitFor} onClose={() => setPermitFor(null)} /> : null}
      <StayReviewQueue />
    </div>
  );
}

/** D-10: record the resort's permit; the tier (the Verified badge) follows from it. */
function PermitDialog({ id, name, permit, onClose }: { id: Id<"resorts">; name: string; permit: Permit; onClose: () => void }) {
  const setPermit = useMutation(api.adminPartners.setResortPermit);
  const { error, pending, run } = useAction();
  const [choice, setChoice] = useState<"on_file" | "in_process" | "none">(permit?.status ?? "none");
  const [expiresOn, setExpiresOn] = useState(permit?.expiresOn ?? "");
  const save = () => void run(() => setPermit({
    resortId: id,
    permit: choice === "none" ? null : choice === "in_process" ? { status: "in_process", expiresOn: null } : { status: "on_file", expiresOn },
  })).then((ok) => { if (ok) onClose(); });

  return (
    <AdminDialog title={`Permit of ${name}`} pending={pending} onClose={onClose}>
      <div className="grid min-w-0 gap-4">
        <Choices value={choice} aria-label="Permit" className="flex flex-wrap gap-2">
          <Choice value="on_file" onClick={() => setChoice("on_file")}>On file</Choice>
          <Choice value="in_process" onClick={() => setChoice("in_process")}>In process</Choice>
          <Choice value="none" onClick={() => setChoice("none")}>None</Choice>
        </Choices>
        {choice === "on_file" ? (
          <label className="grid gap-1 text-sm font-semibold">Expires on
            <DatePicker aria-label="Permit expiry" wrapperClassName="w-full sm:w-56" value={expiresOn} onChange={setExpiresOn} />
          </label>
        ) : null}
        <p className="text-sm text-muted">
          {choice === "on_file" ? "Guests see the Verified badge until it expires." : "No Verified badge. Guests can still book and pay online."}
        </p>
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={pending || (choice === "on_file" && !expiresOn)} onClick={save}>{pending ? "Saving…" : "Save permit"}</Button>
        </div>
      </div>
    </AdminDialog>
  );
}
