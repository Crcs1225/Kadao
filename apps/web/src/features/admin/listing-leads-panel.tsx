"use client";

import { api } from "@kadao/backend/api";
import { CONTACT_LABEL, leadTag, type ContactChannel } from "@kadao/core";
import { useConvex, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, Copy, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { Alert, field, Pill, TableScroll } from "@/components/ui/console-ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { manilaDateTime } from "@/lib/format";

import { AdminLoadMore } from "./admin-pagination";

type Summary = FunctionReturnType<typeof api.listingLeads.summary>;
type Row = Summary["listings"][number];
type ShareSummary = FunctionReturnType<typeof api.shares.summary>;

const PERIODS = [7, 30, 90] as const;
const KIND = { resort: "Stay", restaurant: "Restaurant" } as const;
const PATH = { resort: "/resorts", restaurant: "/restaurants" } as const;

/**
 * Listing leads (decided 2026-12-13): how many tourists opened each resort or restaurant page and
 * tapped its contact links, and where they came from. Free listings first: these are the numbers
 * to show a business before asking it to partner with Kadao.
 */
export function ListingLeadsPanel() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  // Read once (and on Refresh), not live: every page view anywhere adds a lead, which would re-run this big count.
  const convex = useConvex();
  const [result, setResult] = useState<{ days: number; summary?: Summary; shares?: ShareSummary; failed?: boolean } | null>(null);
  const load = useCallback(() => Promise.all([convex.query(api.listingLeads.summary, { days }), convex.query(api.shares.summary, { days })]).then(
    ([summary, shares]) => setResult({ days, summary, shares }),
    () => setResult({ days, failed: true }),
  ), [convex, days]);
  useEffect(() => { void load(); }, [load]);
  const summary = result?.days === days ? result.summary : undefined;
  const shares = result?.days === days ? result.shares : undefined;
  const failed = result?.days === days && result.failed === true;
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted">
        Every resort and restaurant page view and every tap on a free listing&apos;s Facebook, Instagram, website or phone is counted once per visitor a day, with where the visitor came from. Use tagged links (below) in posts so each one shows up here by name.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Choices value={String(days)} aria-label="Period" className="flex flex-wrap gap-2">
          {PERIODS.map((p) => <Choice key={p} value={String(p)} onClick={() => setDays(p)}>Last {p} days</Choice>)}
        </Choices>
        <Button type="button" variant="outline" size="sm" onClick={() => { void load(); }}><RefreshCw size={14} aria-hidden />Refresh</Button>
      </div>
      {failed ? <Alert>Couldn&apos;t load the leads. Check your connection and press Refresh.</Alert> : null}
      {summary === undefined ? (failed ? null : <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">Loading leads…</p>) : <>
        {summary.truncated ? <Alert>Very busy period: only the latest 4,000 leads are counted. Choose a shorter period for exact numbers.</Alert> : null}
        <section aria-label="Totals" className="grid gap-3 sm:grid-cols-3">
          <Stat label="Page views" value={summary.totals.views} />
          <Stat label="Contact taps" value={summary.totals.contacts} />
          <Stat label="Listings with leads" value={summary.listings.filter((l) => l.views + l.contacts > 0).length} />
        </section>
        <ListingTable rows={summary.listings} />
        <Sources sources={summary.sources} />
        {shares ? <Shares shares={shares} /> : null}
        <LinkBuilder rows={summary.listings} />
      </>}
      <Recent />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-[2rem] bg-white p-5 shadow-soft"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-3xl font-extrabold tabular-nums text-ink">{value}</p></div>;
}

function channels(row: Row) {
  const parts = (Object.entries(row.channels) as [ContactChannel, number][]).map(([c, n]) => `${CONTACT_LABEL[c]} ${n}`);
  return parts.length ? parts.join(" · ") : "—";
}

function ListingTable({ rows }: { rows: Row[] }) {
  return (
    <section className="rounded-[2rem] bg-white p-5 shadow-soft sm:p-6" aria-labelledby="per-listing">
      <h2 id="per-listing" className="text-lg font-bold text-ink">Per listing</h2>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted">No resorts or approved restaurants yet.</p> : (
        <TableScroll label="Leads per listing">
          <Table className="mt-3 min-w-[52rem]">
            <TableHeader><TableRow>
              <TableHead>Listing</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Views</TableHead>
              <TableHead className="text-right">Visitors</TableHead><TableHead className="text-right">Contact taps</TableHead>
              <TableHead>By link</TableHead><TableHead>Top sources</TableHead><TableHead>Last</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell><a href={`${PATH[row.kind]}/${row.id}`} target="_blank" rel="noopener" className="font-semibold text-ink hover:text-primary hover:underline">{row.name}</a><span className="block text-xs text-muted">{KIND[row.kind]}</span></TableCell>
                  <TableCell>{row.partner ? <Pill tone="success">Partner</Pill> : row.contactLinks.length ? <Pill tone="primary">Free listing</Pill> : <Pill tone="warning">No contact links</Pill>}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.views}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.visitors}</TableCell>
                  <TableCell className="text-right font-bold tabular-nums">{row.contacts}</TableCell>
                  <TableCell className="text-sm">{channels(row)}</TableCell>
                  <TableCell className="text-sm">{row.topSources.length ? row.topSources.map((s) => `${s.name} (${s.count})`).join(", ") : "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted">{row.lastAt ? manilaDateTime(row.lastAt) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
      <p className="mt-3 text-xs text-muted">Add a free listing&apos;s Facebook, Instagram, website or phone in the Data Console (Resorts or Restaurants). A new restaurant made there has no owner and is approved on the Restaurants page.</p>
    </section>
  );
}

function Sources({ sources }: { sources: Summary["sources"] }) {
  return (
    <section className="rounded-[2rem] bg-white p-5 shadow-soft sm:p-6" aria-labelledby="sources">
      <h2 id="sources" className="text-lg font-bold text-ink">Where visitors came from</h2>
      {sources.length === 0 ? <p className="mt-3 text-sm text-muted">No visits in this period.</p> : (
        <ul className="mt-3 divide-y divide-line text-sm">
          {sources.map((s) => <li key={s.name} className="flex items-center justify-between gap-3 py-2"><span className="font-semibold text-ink">{s.name}</span><span className="text-muted">{s.views} views · {s.contacts} contact taps</span></li>)}
        </ul>
      )}
    </section>
  );
}

/** Visits from links customers shared from a listing page (G-01), and who shared the most (code and first name only). */
function Shares({ shares }: { shares: ShareSummary }) {
  return (
    <section className="rounded-[2rem] bg-white p-5 shadow-soft sm:p-6" aria-labelledby="shares">
      <h2 id="shares" className="text-lg font-bold text-ink">Shared by customers</h2>
      <p className="mt-1 text-sm text-muted">Visits through the Share button on stay, restaurant and guide pages, once per visitor a day. {shares.total} in this period.{shares.truncated ? " Only the latest 4,000 are counted." : ""}</p>
      {shares.listings.length === 0 ? <p className="mt-3 text-sm text-muted">No shared visits in this period.</p> : (
        <div className="mt-3 grid gap-6 lg:grid-cols-2">
          <ul className="divide-y divide-line text-sm" aria-label="Shared listings">
            {shares.listings.map((l) => <li key={l.listingId} className="flex items-center justify-between gap-3 py-2"><span className="font-semibold text-ink">{l.name} <Pill>{SHARE_KIND[l.kind]}</Pill></span><span className="text-muted">{l.visits} visits · {l.sharers} {l.sharers === 1 ? "sharer" : "sharers"}</span></li>)}
          </ul>
          <div>
            <h3 className="text-sm font-bold text-ink">Top sharers</h3>
            {shares.sharers.length === 0 ? <p className="mt-2 text-sm text-muted">No signed-in customer shared yet.</p> : (
              <ul className="mt-2 divide-y divide-line text-sm">
                {shares.sharers.map((s, i) => <li key={`${i}-${s.code}`} className="flex items-center justify-between gap-3 py-2"><span className="text-ink"><b>{s.firstName}</b> <span className="font-mono text-muted">{s.code}</span></span><span className="text-muted">{s.visits} visits</span></li>)}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const SHARE_KIND = { resort: "Stay", restaurant: "Restaurant", guide: "Guide" } as const;

const noSubscribe = () => () => {};

/** A tagged link to a listing (or the home page) for a post, a page bio or an ad. */
function LinkBuilder({ rows }: { rows: Row[] }) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const [target, setTarget] = useState("");
  const [source, setSource] = useState("facebook");
  const [medium, setMedium] = useState("social");
  const [campaign, setCampaign] = useState("");
  const [copied, setCopied] = useState(false);
  const row = rows.find((r) => r.id === target);
  const params = new URLSearchParams({ utm_source: leadTag(source) ?? "kadao", utm_medium: leadTag(medium) ?? "link", ...(leadTag(campaign, 80) ? { utm_campaign: leadTag(campaign, 80)! } : {}) });
  const link = origin ? `${origin}${row ? `${PATH[row.kind]}/${row.id}` : "/"}?${params}` : "";
  return (
    <section className="rounded-[2rem] bg-white p-5 shadow-soft sm:p-6" aria-labelledby="link-builder">
      <h2 id="link-builder" className="text-lg font-bold text-ink">Tagged link</h2>
      <p className="mt-1 text-sm text-muted">Make a link for a post or bio. Visits through it are listed under its source here.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-semibold text-ink">Page
          <Select value={target || "home"} onValueChange={(v) => setTarget(v === "home" ? "" : v)}>
            <SelectTrigger className="mt-1 font-normal"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="home">Kadao home page</SelectItem>
              {rows.map((r) => <SelectItem key={r.id} value={r.id}>{r.name} ({KIND[r.kind]})</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className="text-sm font-semibold text-ink">Source<Input className={`${field} mt-1`} value={source} onChange={(e) => setSource(e.target.value)} placeholder="facebook, tiktok, reddit" /></label>
        <label className="text-sm font-semibold text-ink">Medium<Input className={`${field} mt-1`} value={medium} onChange={(e) => setMedium(e.target.value)} placeholder="social, vlog, ad" /></label>
        <label className="text-sm font-semibold text-ink">Campaign (optional)<Input className={`${field} mt-1`} value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="dec_launch" /></label>
      </div>
      <p className="mt-3 break-all rounded-xl bg-slate-50 p-3 text-sm text-ink">{link}</p>
      <Button type="button" variant="outline" className="mt-2" disabled={!link} onClick={() => {
        void navigator.clipboard?.writeText(link).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }, () => window.prompt("Copy this link:", link));
      }}>{copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}{copied ? "Copied" : "Copy link"}</Button>
    </section>
  );
}

function Recent() {
  const { results, status, loadMore } = usePaginatedQuery(api.listingLeads.recent, {}, { initialNumItems: 20 });
  return (
    <section className="rounded-[2rem] bg-white p-5 shadow-soft sm:p-6" aria-labelledby="recent-leads">
      <h2 id="recent-leads" className="text-lg font-bold text-ink">Latest leads</h2>
      {!results.length ? <p className="mt-3 text-sm text-muted">{status === "LoadingFirstPage" ? "Loading…" : "No leads yet."}</p> : (
        <ul className="mt-3 divide-y divide-line text-sm">
          {results.map((r) => (
            <li key={r._id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <span><span className="font-semibold text-ink">{r.name}</span> <span className="text-muted">· {r.event === "view" ? "opened the page" : `tapped ${CONTACT_LABEL[r.channel!]}`}</span></span>
              <span className="text-muted">{r.source} / {r.medium}{r.campaign ? ` / ${r.campaign}` : ""} · {r.via === "app" ? "app" : "web"} · {manilaDateTime(r.at)}</span>
            </li>
          ))}
        </ul>
      )}
      <AdminLoadMore status={status} loadMore={loadMore} label="leads" />
    </section>
  );
}
