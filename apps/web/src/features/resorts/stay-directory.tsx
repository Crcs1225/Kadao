"use client";

import { api } from "@kadao/backend/api";
import { usePaginatedQuery } from "convex/react";
import { rankResorts, STAY_KIND_LABEL, stayLook } from "@kadao/core";
import Image from "next/image";
import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Pill } from "@/components/ui/console-ui";
import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { TrustedBadge } from "@/components/ui/trusted-badge";
import { button, LoadOlder, PageTitle } from "@/features/tourist/tourist-ui";
import { manilaToday } from "@/lib/format";
import { HeartButton } from "@/features/favorites/heart-button";

import { stayDemoMedia } from "./stay-demo-media";
import { StayPlaceholder } from "./stay-placeholder";
import { Loading } from "@/components/ui/loading";
import { Input } from "@/components/ui/input";

export const stayTypes = { resort: "Resort", hotel: "Hotel", transient: "Transient stay" } as const;

export type Stay = FunctionReturnType<typeof api.catalog.resortDirectory>["page"][number];

const PAGE = 15;

/** `initial`: the whole list as the server read it, shown until the live list is as long. */
export function StayDirectory({ publicPage = false, initial }: { publicPage?: boolean; initial?: Stay[] | null }) {
  const tenantSlug = useCatalogTenant();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const { results: live, status, loadMore } = usePaginatedQuery(api.catalog.resortDirectory, { tenantSlug, onDate: manilaToday() }, { initialNumItems: PAGE });
  const wanted = initial?.length ?? 0;
  useEffect(() => {
    if (status === "CanLoadMore" && live.length < wanted) loadMore(PAGE);
  }, [status, live.length, wanted, loadMore]);
  const fromServer = initial?.length && status !== "Exhausted" && live.length < initial.length ? initial : null;
  const stays = fromServer ?? live;
  const matching = rankResorts(stays).filter((stay) => (kind === "all" || stay.stayType === kind) &&
    `${stay.name} ${stay.description}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className={publicPage ? "mx-auto max-w-7xl px-4 py-10 sm:px-8" : undefined}>
      <PageTitle title="Stays in Bolinao" actions={!publicPage && <Link href="/dashboard/stays/requests" className={button.outline}>My stays</Link>}>
        Find a resort, hotel, or transient stay and check available dates.
      </PageTitle>
      <div className="mb-6 flex flex-wrap gap-3">
        <label className="w-full sm:max-w-sm"><span className="sr-only">Search stays</span>
          <Input className="min-h-11 rounded-2xl px-4" type="search" placeholder="Search stays" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label><span className="sr-only">Property type</span>
          <Select value={kind} onValueChange={(v) => setKind(v)}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="all">All property types</SelectItem>
            {Object.entries(stayTypes).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent></Select>
        </label>
      </div>
      {status === "LoadingFirstPage" && !fromServer ? <Loading label="Loading stays…" /> : matching.length === 0 ? <p>{status === "Exhausted" || fromServer ? "No stays match your search." : "No matches in the stays loaded so far."}</p> : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {matching.map((stay) => {
            const cover = stay.cover ?? stayDemoMedia(stay.demoMedia)?.cover ?? null;
            return (
              <li key={stay._id} className="relative min-w-0">
                <HeartButton kind="stay" targetId={stay._id} name={stay.name} className="absolute top-3 right-3 z-10" />
                <Card className="h-full overflow-hidden">
                  {cover ? <div className="relative aspect-video"><Image src={cover} alt="" fill unoptimized={Boolean(stay.cover)} className="object-cover" sizes="(max-width: 640px) 100vw, 420px" /></div> :
                    <div className="aspect-video"><StayPlaceholder stayType={stay.stayType} name={stay.name} /></div>}
                  <div className="space-y-3 p-5">
                    <div className="flex flex-wrap gap-2"><Pill>{STAY_KIND_LABEL[stayLook(stay.stayType, stay.name).kind]}</Pill>{stay.tier === "verified" && <Pill tone={TIER_PILL[stay.tier].tone}>{TIER_PILL[stay.tier].label}</Pill>}{stay.kmFromTown != null && <Pill>{stay.kmFromTown === 0 ? "In town" : `About ${stay.kmFromTown} km from town`}</Pill>}{stay.trusted ? <TrustedBadge /> : null}</div>
                    <h2 className="break-words text-xl font-extrabold">{stay.name}</h2>
                    <p className="line-clamp-3 text-sm text-muted">{stay.description}</p>
                    <Link href={publicPage ? `/resorts/${stay._id}` : `/dashboard/stays/${stay._id}`} className={button.primary}>{stay.canBookOnline ? "View rooms & dates" : "View details"}</Link>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {fromServer ? null : <LoadOlder status={status} onLoad={() => loadMore(PAGE)} label="Show more stays" />}
    </div>
  );
}
