"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Search, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminSearchInput, adminTableHeader, adminTableRows } from "./admin-table";
import { useAction } from "./use-action";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { RestaurantPaperCell, RestaurantPermitQueue } from "./restaurant-permit-admin";
import { StrikeNote } from "./strike-note";
import { AddListingButton, ListingActions, OwnerPill, OwnershipFilter, type Ownership } from "./listing-admin";

const FILTERS = ["all", "pending", "approved", "suspended"] as const;
const TONE = { pending: "warning", approved: "success", suspended: "danger" } as const;
const LABEL = { pending: "Waiting for approval", approved: "Listed", suspended: "Hidden" } as const;

/** P2-12: approve, hide or reinstate restaurants. Check the business permit before approving. */
export function RestaurantsAdminPanel() {
  const setStatus = useMutation(api.restaurants.setStatus);
  const { error, pending, run } = useAction();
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
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DashboardHeading title="Restaurants" icon={<UtensilsCrossed className="text-primary" aria-hidden="true" />} />
          <AddListingButton kind="restaurant" />
        </div>
        <p className="text-sm text-muted">Approve a restaurant after checking its business permit. Only listed restaurants are shown to tourists. Online orders need a business permit or barangay business clearance on file (Verified). A free listing has no owner account: tourists reach the place through its own contacts. Every change is logged.</p>
        <OwnershipFilter value={ownership} onChange={setOwnership} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Choices value={String(filter)} aria-label="Restaurant status" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <Choice key={f} value={String(f)} className="capitalize" onClick={() => setFilter(f)}>
                {f === "all" ? "All" : LABEL[f]}
              </Choice>
            ))}
          </Choices>
          <label className="relative w-full sm:w-72">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" aria-label="Search restaurants" placeholder="Search restaurants…" maxLength={160} value={search} onChange={(e) => setSearch(e.target.value)} className={adminSearchInput} />
          </label>
        </div>
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <AdminTable label="Restaurants" className="min-w-[58rem]">
        <TableHeader className={adminTableHeader}>
          <TableRow>
            <TableHead scope="col" className="px-5 py-4 sm:px-8">Restaurant</TableHead>
            <TableHead scope="col" className="px-4 py-4">Owner</TableHead>
            <TableHead scope="col" className="px-4 py-4">Menu</TableHead>
            <TableHead scope="col" className="px-4 py-4">Paper</TableHead>
            <TableHead scope="col" className="px-4 py-4">Status</TableHead>
            <TableHead scope="col" className="px-5 py-4 text-right sm:px-8">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={adminTableRows}>
          {shown.map((r) => (
            <TableRow key={r._id} className="hover:bg-slate-50">
              <TableCell className="px-5 py-4 sm:px-8">
                <p className="font-bold text-ink">{r.name}</p>
                <p className="text-xs text-muted">{r.cuisine} · {r.address}{r.phone ? ` · ${r.phone}` : ""}</p>
              </TableCell>
              <TableCell className="px-4 py-4">
                <OwnerPill owner={r.owner} />
                {r.owner ? <><p className="mt-1 text-ink">{r.owner.name}</p><p className="text-xs text-muted">@{r.owner.username}</p></> : null}
                <div className="mt-2">
                  <ListingActions kind="restaurant" id={r._id} name={r.name} owner={r.owner}
                    fields={{ name: r.name, cuisine: r.cuisine, address: r.address, phone: r.phone, ...r.details }} />
                </div>
              </TableCell>
              <TableCell className="px-4 py-4">
                <p>{r.dishes} dishes</p>
                <p className="text-xs text-muted">{r.acceptsPreorders ? "Takes pre-orders" : "No pre-orders"}</p>
              </TableCell>
              <TableCell className="px-4 py-4"><RestaurantPaperCell key={`${r._id}-${r.permit?.expiresOn ?? ""}`} restaurantId={r._id} permit={r.permit} /></TableCell>
              <TableCell className="px-4 py-4"><Pill tone={TONE[r.status]}>{LABEL[r.status]}</Pill><StrikeNote partner={r} partnerId={r._id} name={r.name} /></TableCell>
              <TableCell className="space-x-2 whitespace-nowrap px-5 py-4 text-right sm:px-8">
                {r.status === "approved" ? <Link href={`/restaurants/${r._id}`} className="text-sm font-semibold text-primary underline">Public page</Link> : null}
                {r.status !== "approved" ? (
                  <Button type="button" disabled={pending} onClick={() => void run(() => setStatus({ restaurantId: r._id, status: "approved" }))}>
                    {r.status === "suspended" ? "Reinstate" : "Approve"}
                  </Button>
                ) : (
                  <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => setStatus({ restaurantId: r._id, status: "suspended" }))}>Hide</Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!shown.length ? (
            <TableRow><TableCell colSpan={6} className="px-5 py-8 text-sm text-muted sm:px-8">{pageStatus === "LoadingFirstPage" || pageStatus === "LoadingMore" ? "Loading restaurants..." : pageStatus === "Exhausted" ? "No restaurants match." : "No matches in the restaurants checked so far."}</TableCell></TableRow>
          ) : null}
        </TableBody>
      </AdminTable>
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="restaurants" searching={Boolean(needle) || ownership !== "all"} automatic={false} />
    </Card>
    </div>
  );
}
