"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import { Search, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { Alert, btn, Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";

import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminFilterPill, adminSearchInput, adminTableHeader, adminTableRows } from "./admin-table";
import { useAction } from "./use-action";

const FILTERS = ["all", "pending", "approved", "suspended"] as const;
const TONE = { pending: "warning", approved: "success", suspended: "danger" } as const;
const LABEL = { pending: "Waiting for approval", approved: "Listed", suspended: "Hidden" } as const;

/** P2-12: approve, hide or reinstate restaurants. Check the business permit before approving. */
export function RestaurantsAdminPanel() {
  const setStatus = useMutation(api.restaurants.setStatus);
  const { error, pending, run } = useAction();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [search, setSearch] = useState("");
  const needle = search.trim();
  const { results: shown, status: pageStatus, loadMore } = usePaginatedQuery(api.restaurants.adminPage, {
    status: filter === "all" ? undefined : filter,
    search: needle || undefined,
  }, { initialNumItems: 10 });

  return (
    <Card as="section" className="overflow-hidden rounded-[2.5rem]" aria-label="Restaurants">
      <div className="space-y-5 border-b border-line px-5 py-6 sm:px-8">
        <DashboardHeading title="Restaurants" icon={<UtensilsCrossed className="text-primary" aria-hidden="true" />} />
        <p className="text-sm text-muted">Approve a restaurant after checking its business permit. Only listed restaurants are shown to tourists. Every change is logged.</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Restaurant status" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} className={`${adminFilterPill(filter === f)} capitalize`} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : LABEL[f]}
              </button>
            ))}
          </div>
          <label className="relative w-full sm:w-72">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input type="search" aria-label="Search restaurants" placeholder="Search restaurants…" maxLength={160} value={search} onChange={(e) => setSearch(e.target.value)} className={adminSearchInput} />
          </label>
        </div>
        {error ? <Alert>{error}</Alert> : null}
      </div>

      <AdminTable label="Restaurants" className="min-w-[48rem]">
        <thead className={adminTableHeader}>
          <tr>
            <th scope="col" className="px-5 py-4 sm:px-8">Restaurant</th>
            <th scope="col" className="px-4 py-4">Owner</th>
            <th scope="col" className="px-4 py-4">Menu</th>
            <th scope="col" className="px-4 py-4">Status</th>
            <th scope="col" className="px-5 py-4 text-right sm:px-8">Action</th>
          </tr>
        </thead>
        <tbody className={adminTableRows}>
          {shown.map((r) => (
            <tr key={r._id} className="hover:bg-slate-50">
              <td className="px-5 py-4 sm:px-8">
                <p className="font-bold text-ink">{r.name}</p>
                <p className="text-xs text-muted">{r.cuisine} · {r.address}{r.phone ? ` · ${r.phone}` : ""}</p>
              </td>
              <td className="px-4 py-4">{r.owner ? <><p className="text-ink">{r.owner.name}</p><p className="text-xs text-muted">@{r.owner.username}</p></> : <span className="text-muted">No owner account</span>}</td>
              <td className="px-4 py-4">
                <p>{r.dishes} dishes</p>
                <p className="text-xs text-muted">{r.acceptsPreorders ? "Takes pre-orders" : "No pre-orders"}</p>
              </td>
              <td className="px-4 py-4"><Pill tone={TONE[r.status]}>{LABEL[r.status]}</Pill></td>
              <td className="space-x-2 whitespace-nowrap px-5 py-4 text-right sm:px-8">
                {r.status === "approved" ? <Link href={`/restaurants/${r._id}`} className="text-sm font-semibold text-primary underline">Public page</Link> : null}
                {r.status !== "approved" ? (
                  <button type="button" className={btn.primary} disabled={pending} onClick={() => void run(() => setStatus({ restaurantId: r._id, status: "approved" }))}>
                    {r.status === "suspended" ? "Reinstate" : "Approve"}
                  </button>
                ) : (
                  <button type="button" className={btn.outline} disabled={pending} onClick={() => void run(() => setStatus({ restaurantId: r._id, status: "suspended" }))}>Hide</button>
                )}
              </td>
            </tr>
          ))}
          {!shown.length ? (
            <tr><td colSpan={5} className="px-5 py-8 text-sm text-muted sm:px-8">{pageStatus === "LoadingFirstPage" || pageStatus === "LoadingMore" ? "Loading restaurants..." : pageStatus === "Exhausted" ? "No restaurants match." : "No matches in the restaurants checked so far."}</td></tr>
          ) : null}
        </tbody>
      </AdminTable>
      <AdminLoadMore status={pageStatus} loadMore={loadMore} label="restaurants" searching={Boolean(needle)} automatic={false} />
    </Card>
  );
}
