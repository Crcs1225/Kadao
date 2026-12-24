"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Search, UtensilsCrossed } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Choice, Choices } from "@/components/ui/choices";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { Input } from "@/components/ui/input";

import { MapPinForm } from "@/features/maps/map-pin-form";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { adminSearchInput } from "./admin-table";
import { AddListingButton, ListingActions, ListingCard, OwnerFact, OwnerPill, OwnershipFilter, type Ownership } from "./listing-admin";
import { RestaurantPaperCell, RestaurantPermitQueue } from "./restaurant-permit-admin";
import { StrikeNote } from "./strike-note";
import { useAction } from "./use-action";

const FILTERS = ["all", "pending", "approved", "suspended"] as const;
const TONE = { pending: "warning", approved: "success", suspended: "danger" } as const;
const LABEL = { pending: "Waiting for approval", approved: "Listed", suspended: "Hidden" } as const;

/** P2-12: approve, hide or reinstate restaurants. Check the business permit before approving. */
export function RestaurantsAdminPanel() {
  const setStatus = useMutation(api.restaurants.setStatus);
  const setLocation = useMutation(api.restaurants.adminSetLocation);
  const [pinning, setPinning] = useState<{ _id: Id<"restaurants">; name: string; location: { lat: number; lng: number } | null } | null>(null);
  const { error, pending, run } = useAction();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [ownership, setOwnership] = useState<Ownership>("all");
  const [search, setSearch] = useState("");
  const needle = search.trim();
  const { results: shown, status: pageStatus, loadMore } = usePaginatedQuery(api.restaurants.adminPage, {
    status: filter === "all" ? undefined : filter,
    search: needle || undefined,
    ...(ownership === "all" ? {} : { ownership }),
  }, { initialNumItems: 10 });

  return (
    <div className="space-y-5">
      <RestaurantPermitQueue />
      <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Restaurants">
        <div className="space-y-4 border-b border-line px-5 py-6 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <DashboardHeading title="Restaurants" icon={<UtensilsCrossed className="text-primary" aria-hidden="true" />} />
            <AddListingButton kind="restaurant" />
          </div>
          <p className="text-sm text-muted">
            Check that the restaurant is real, then approve it: tourists see only listed ones. A business permit or barangay clearance gives it the Verified badge.
            A free listing has no owner account, so tourists contact the place directly.
          </p>
          <div className="grid gap-3">
            <Choices value={String(filter)} aria-label="Restaurant status" className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <Choice key={f} value={String(f)} onClick={() => setFilter(f)}>{f === "all" ? "All" : LABEL[f]}</Choice>
              ))}
            </Choices>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <OwnershipFilter value={ownership} onChange={setOwnership} />
              <label className="relative w-full sm:w-72">
                <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                <Input type="search" aria-label="Search restaurants" placeholder="Search restaurants…" maxLength={160} value={search} onChange={(e) => setSearch(e.target.value)} className={adminSearchInput} />
              </label>
            </div>
          </div>
          {error ? <Alert>{error}</Alert> : null}
        </div>

        <ul className="divide-y divide-line" aria-label="Restaurants">
          {shown.map((r) => (
            <ListingCard
              key={r._id}
              title={r.name}
              badges={<><Pill tone={TONE[r.status]}>{LABEL[r.status]}</Pill><OwnerPill owner={r.owner} /></>}
              meta={[r.cuisine, r.address, r.phone, r.location ? "Map pin set" : "No map pin"].filter(Boolean).join(" · ")}
              facts={[
                { label: "Owner", value: <OwnerFact owner={r.owner} /> },
                { label: "Paper", value: <RestaurantPaperCell key={`${r._id}-${r.permit?.expiresOn ?? ""}`} restaurantId={r._id} permit={r.permit} /> },
                { label: "Menu", value: <>{r.dishes} {r.dishes === 1 ? "dish" : "dishes"}<span className="block text-xs text-muted">{r.acceptsPreorders ? "Takes pre-orders" : "No pre-orders"}</span></> },
              ]}
              footer={<StrikeNote partner={r} partnerId={r._id} name={r.name} />}
              actions={
                <>
                  {r.status !== "approved" ? (
                    <Button type="button" size="sm" disabled={pending} onClick={() => void run(() => setStatus({ restaurantId: r._id, status: "approved" }))}>
                      {r.status === "suspended" ? "Reinstate" : "Approve"}
                    </Button>
                  ) : null}
                  <ListingActions kind="restaurant" id={r._id} name={r.name} owner={r.owner}
                    fields={{ name: r.name, cuisine: r.cuisine, address: r.address, phone: r.phone, ...r.details }}
                    items={[
                      { label: r.location ? "Move map pin" : "Set map pin", onSelect: () => setPinning({ _id: r._id, name: r.name, location: r.location }) },
                      ...(r.status === "approved" ? [
                        { label: "Public page", href: `/restaurants/${r._id}` },
                        { label: "Hide from tourists", onSelect: async () => {
                          if (await confirm({ title: `Hide ${r.name}?`, body: "Tourists no longer see it and nobody can order, until you press Reinstate.", confirmLabel: "Hide", danger: true })) void run(() => setStatus({ restaurantId: r._id, status: "suspended" }));
                        } },
                      ] : []),
                    ]} />
                </>
              }
            />
          ))}
          {!shown.length ? (
            <li className="px-5 py-8 text-sm text-muted sm:px-8">
              {pageStatus === "LoadingFirstPage" || pageStatus === "LoadingMore" ? "Loading restaurants…" : pageStatus === "Exhausted" ? "No restaurants match." : "No matches in the restaurants checked so far."}
            </li>
          ) : null}
        </ul>
        <AdminLoadMore status={pageStatus} loadMore={loadMore} label="restaurants" searching={Boolean(needle) || ownership !== "all"} automatic={false} />
      </Card>
      {pinning ? (
        <AdminDialog title={`Map pin of ${pinning.name}`} pending={false} onClose={() => setPinning(null)}>
          <MapPinForm location={pinning.location} pinLabel={pinning.name}
            save={(location) => setLocation({ restaurantId: pinning._id, location })}
            help="Put the pin on the entrance. Set it only when you know the exact place: tourists book rides to it." />
          <div className="mt-4 flex justify-end"><Button type="button" variant="outline" onClick={() => setPinning(null)}>Close</Button></div>
        </AdminDialog>
      ) : null}
    </div>
  );
}
