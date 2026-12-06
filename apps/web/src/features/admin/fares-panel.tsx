"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { manilaToday, peso } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { fareCentavos } from "./money-input";
import { RideCatalogForm } from "./ride-catalog-form";
import { useAction } from "./use-action";
import { PricingRequests } from "./pricing-requests";
import { PageLoading } from "@/components/ui/loading";

type FareTable = FunctionReturnType<typeof api.admin.fareTables>["tables"][number];
type Place = { id: string; name: string };
type Editor = { mode: "create"; table: FareTable | null } | { mode: "edit"; table: FareTable };

export function FaresPanel() {
  const data = useQuery(api.admin.fareTables, { onDate: manilaToday() });
  const profile = useQuery(api.me.profile);
  const [editor, setEditor] = useState<Editor | null>(null);
  const { results: rows, status, loadMore } = usePaginatedQuery(api.admin.farePage, {}, { initialNumItems: 10 });
  if (!data) return <PageLoading />;
  const placeNames = new Map(data.places.map((place) => [place.id, place.name]));
  const inForce = data.tables.find((table) => table.version === data.inForceVersion);
  const draft = data.tables.find((table) => table.approvalRef === null);
  const scheduled = data.tables.find((table) => table.approvalRef !== null && table.effectiveFrom > manilaToday());

  return (
    <div className="space-y-5"><Section variant="admin" title="Fare tables" action={
      draft ? (
        <button type="button" aria-haspopup="dialog" className={btn.primary} onClick={() => setEditor({ mode: "edit", table: draft })}>
          Manage draft
        </button>
      ) : (
        <button type="button" aria-haspopup="dialog" disabled={!inForce && (Boolean(scheduled) || !data.destinations.length)} className={btn.primary}
          onClick={() => setEditor({ mode: "create", table: inForce ?? null })}>
          New fare draft
        </button>
      )
    }>
      <p className="mb-4 text-sm text-muted">Quotes use the approved fare table in force on the trip date. Admins draft fares. A Super Admin publishes them with the official approval reference.</p>
      {!inForce && <div className="mb-4 space-y-2 rounded-card border border-line p-4 text-sm">
        <p className="font-semibold">Official fares are not in force</p>
        <p className="text-muted">{draft?.lguNote ? "Review the LGU note below and correct the draft before resubmitting." : draft ? "A Super Admin can publish this draft after verifying the official approval reference." : scheduled ? `The approved fare table v${scheduled.version} takes effect on ${scheduled.effectiveFrom}.` : data.destinations.length ? "Enter verified fares in a new draft for Super Admin publication." : "Add fare destinations before creating the first fare draft."}</p>
        {!draft && !scheduled && !data.destinations.length && (profile?.activeRole === "super_admin"
          ? <Link href="/admin/data" className={btn.outline}>Open Data Console</Link>
          : <p className="text-muted">Ask a Super Admin to add the destinations in Data Console.</p>)}
      </div>}
      <RideCatalogForm />
      <div className="space-y-4">
        {rows.map((table) => {
          const isDraft = table.approvalRef === null;
          return (
            <div key={table.version} className="rounded-card border border-line p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="font-bold">v{table.version}</span>
                {table.version === data.inForceVersion ? <Pill tone="success">In force today</Pill> : isDraft ? <Pill tone="warning">{table.lguNote ? "Sent back by the LGU" : "Ready for review"}</Pill> : <Pill>Approved</Pill>}
                <span className="text-sm text-muted">From {table.effectiveFrom}{table.approvalRef ? ` · ${table.approvalRef}` : ""}</span>
                {table.lguNote ? <span className="w-full text-sm text-danger">LGU note: {table.lguNote}. Edit the draft before publishing.</span> : null}
                {isDraft && !table.lguNote && profile?.activeRole === "super_admin" && <PublishFare key={table.revision} table={table} placeNames={placeNames} />}
                {isDraft ? (
                  <button type="button" aria-haspopup="dialog" className={`${btn.outline} ml-auto`}
                    onClick={() => setEditor({ mode: "edit", table })}>Edit draft</button>
                ) : null}
              </div>
              <AdminTable label={`Fare table v${table.version}`}>
                <thead className={adminTableHeader}><tr><th scope="col" className="px-3 py-3">Pickup</th><th scope="col" className="px-3 py-3">Drop-off</th><th scope="col" className="px-3 py-3 text-right">TODA fare</th></tr></thead>
                <tbody className={adminTableRows}>
                  {table.entries.map((entry) => (
                    <tr key={entry.destinationSlug}>
                      <td className="px-3 py-2">{placeNames.get("terminal")}</td>
                      <td className="px-3 py-2">{entry.destinationName}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{peso(entry.fare)}</td>
                    </tr>
                  ))}
                  {table.routes.map((route) => (
                    <tr key={JSON.stringify([route.from, route.to])}>
                      <td className="px-3 py-2">{placeNames.get(route.from) ?? "Unavailable place"}</td>
                      <td className="px-3 py-2">{placeNames.get(route.to) ?? "Unavailable place"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{peso(route.fare)}</td>
                    </tr>
                  ))}
                </tbody>
              </AdminTable>
            </div>
          );
        })}
      </div>
      <AdminLoadMore status={status} loadMore={loadMore} label="fare table versions" />
      {editor ? <FareDraftDialog editor={editor} places={data.places} destinations={data.destinations} onClose={() => setEditor(null)} /> : null}
    </Section><PricingRequests /></div>
  );
}

function PublishFare({ table, placeNames }: { table: FareTable; placeNames: Map<string, string> }) {
  const publish = useMutation(api.admin.approveFareTable);
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState("");
  const [reviewed, setReviewed] = useState<string | null>(null);
  const preview = useQuery(api.admin.previewFarePublication, open ? { version: table.version } : "skip");
  const removedKeys = preview?.removedRoutes.map(({ from, to }) => JSON.stringify([from, to])) ?? [];
  const removalSignature = JSON.stringify([preview?.effectiveFrom, removedKeys]);
  const canPublish = preview?.revision === table.revision && (!removedKeys.length || reviewed === removalSignature);
  const { error, pending, run } = useAction();
  return <>
    <button type="button" className={btn.primary} onClick={() => { setReviewed(null); setOpen(true); }}>Publish fare table</button>
    {open && <AdminDialog title={`Publish fare table v${table.version}`} pending={pending} onClose={() => setOpen(false)}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (!pending && canPublish && await run(() => publish({ version: table.version, revision: table.revision, approvalRef: reference, removedRouteKeys: removedKeys }))) setOpen(false);
      }}>
        <p className="text-sm text-muted">Confirm the reviewed fares and record the official TODA fare approval. The table applies from its effective date, or today if that date has passed.</p>
        {!preview && <p role="status" className="text-sm text-muted">Checking which routes will change...</p>}
        {!!preview?.removedRoutes.length && <div className="space-y-2 rounded-input bg-warning-soft p-3 text-sm">
          <p className="font-semibold">These routes will no longer have a one-way fare on {preview.effectiveFrom}.</p>
          <ul className="list-disc pl-5">{preview.removedRoutes.map(({ from, to }) =>
            <li key={JSON.stringify([from, to])}>{placeNames.get(from) ?? from} to {placeNames.get(to) ?? to}</li>
          )}</ul>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={reviewed === removalSignature} onChange={(event) => setReviewed(event.target.checked ? removalSignature : null)} />
            I reviewed and intend to remove these routes.
          </label>
        </div>}
        <label className="block text-sm font-semibold">Official approval reference
          <input className={field} required maxLength={80} value={reference} onChange={(event) => setReference(event.target.value)} />
        </label>
        {error && <Alert>{error}</Alert>}
        <button type="submit" className={btn.primary} disabled={pending || !canPublish || !reference.trim()}>Publish this revision</button>
      </form>
    </AdminDialog>}
  </>;
}

function FareDraftDialog({ editor, places, destinations, onClose }: {
  editor: Editor;
  places: Place[];
  destinations: Array<{ slug: string; name: string }>;
  onClose: () => void;
}) {
  const { mode, table } = editor;
  const listedDestinations = table?.entries ?? destinations.map(({ slug, name }) => ({ destinationSlug: slug, destinationName: name }));
  const create = useMutation(api.admin.createFareDraft);
  const update = useMutation(api.admin.updateFareDraft);
  const { error, pending, run } = useAction();
  const [effectiveFrom, setEffectiveFrom] = useState(editor.mode === "create" ? manilaToday() : editor.table.effectiveFrom);
  const [fares, setFares] = useState(() => Object.fromEntries((table?.entries ?? []).map((entry) => [entry.destinationSlug, String(entry.fare / 100)])));
  const [routes, setRoutes] = useState(() => (table?.routes ?? []).map((route, index) => ({ ...route, fare: String(route.fare / 100), key: index })));
  const [nextKey, setNextKey] = useState(routes.length);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const saved = await run(async () => {
      const entries = listedDestinations.map(({ destinationSlug }) => {
        const fare = fareCentavos(fares[destinationSlug]);
        if (fare === null) throw new Error("Enter a valid fare for every destination.");
        return { destinationSlug, fare };
      });
      const routeFares = routes.map(({ from, to, fare }) => {
        const amount = fareCentavos(fare);
        if (amount === null) throw new Error("Enter a valid fare for every route.");
        return { from, to, fare: amount };
      });
      if (editor.mode === "create") await create({ effectiveFrom, entries, routes: routeFares });
      else await update({ version: editor.table.version, revision: editor.table.revision, effectiveFrom, entries, routes: routeFares });
    });
    if (saved) onClose();
  }

  return (
    <AdminDialog title={mode === "create" ? "New fare draft" : `Manage fare draft v${editor.table?.version}`} pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
        <p className="text-sm text-muted">{mode === "create" ? table ? `Starting with the fares from v${table.version}. Save it for Super Admin review.` : "Enter verified amounts for each destination. Save it for Super Admin review." : "Saving creates a new revision for review."}</p>
        <fieldset disabled={pending} className="space-y-4">
          <label className="grid gap-1 text-sm font-semibold">
            Effective from
            <input className={field} type="date" value={effectiveFrom} required onChange={(event) => setEffectiveFrom(event.target.value)} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {listedDestinations.map(({ destinationSlug, destinationName }) => (
              <label key={destinationSlug} className="grid gap-1 text-sm font-semibold">
                {destinationName} (₱)
                <input className={field} type="number" min="0" step="0.01" required value={fares[destinationSlug] ?? ""}
                  onChange={(event) => setFares({ ...fares, [destinationSlug]: event.target.value })} />
              </label>
            ))}
          </div>
          <div className="space-y-3 border-t border-line pt-4">
            <h3 className="font-bold">Additional one-way routes</h3>
            <p className="text-sm text-muted">Add a fare for each direction separately. These fares become bookable when the approved table takes effect.</p>
            {routes.map((route) => (
              <div key={route.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
                {(["from", "to"] as const).map((side) => (
                  <label key={side} className="grid gap-1 text-sm font-semibold">
                    {side === "from" ? "Pickup" : "Drop-off"}
                    <select className={field} required value={route[side]} onChange={(event) => setRoutes(
                      routes.map((row) => row.key === route.key ? { ...row, [side]: event.target.value } : row),
                    )}>
                      <option value="">Choose a place</option>
                      {places.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
                    </select>
                  </label>
                ))}
                <label className="grid gap-1 text-sm font-semibold">
                  TODA fare (PHP)
                  <input className={field} type="number" min="0" step="0.01" required value={route.fare}
                    onChange={(event) => setRoutes(routes.map((row) => row.key === route.key ? { ...row, fare: event.target.value } : row))} />
                </label>
                <button type="button" className={`${btn.outline} self-end`} onClick={() => setRoutes(routes.filter((row) => row.key !== route.key))}>Remove route</button>
              </div>
            ))}
            <button type="button" className={btn.outline} disabled={routes.length >= 100} onClick={() => {
              setRoutes([...routes, { from: "", to: "", fare: "", key: nextKey }]);
              setNextKey(nextKey + 1);
            }}>Add route fare</button>
          </div>
        </fieldset>
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.outline} disabled={pending} onClick={onClose}>Cancel</button>
          <button type="submit" className={btn.primary} disabled={pending}>{pending ? "Saving…" : "Save fare draft"}</button>
        </div>
      </form>
    </AdminDialog>
  );
}
