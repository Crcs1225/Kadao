"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, errorText, field, manilaToday, PageHeader, peso, Pill, Section, TIER_PILL } from "@/components/console-ui";

const TABS = ["Settings", "Fare tables", "Drivers", "Resorts", "Reports", "Demo data"] as const;
type Tab = (typeof TABS)[number];

/** D-10 admin console: versioned settings and fares, verification, reports, demo reset. */
export function AdminConsole() {
  const [tab, setTab] = useState<Tab>("Settings");
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Admin" summary="Settings and fares are versioned: a change is a new version, and every booking keeps the version it was quoted with." />
      <nav className="flex flex-wrap gap-2" aria-label="Admin sections">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} aria-current={t === tab ? "page" : undefined} className={t === tab ? btn.primary : btn.outline}>
            {t}
          </button>
        ))}
      </nav>
      {tab === "Settings" ? <SettingsPanel /> : null}
      {tab === "Fare tables" ? <FaresPanel /> : null}
      {tab === "Drivers" ? <DriversPanel /> : null}
      {tab === "Resorts" ? <ResortsPanel /> : null}
      {tab === "Reports" ? <ReportsPanel /> : null}
      {tab === "Demo data" ? <DemoPanel /> : null}
    </div>
  );
}

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    setPending(true);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { error, pending, run };
}

// ───────────────────────── Settings ─────────────────────────

const toCentavos = (pesos: string) => Math.round(Number(pesos) * 100);

/** A typed fare in pesos, or null if empty / not a number (never silently ₱0). */
const fareCentavos = (pesos: string | undefined) => {
  const t = (pesos ?? "").trim();
  if (t === "" || !Number.isFinite(Number(t)) || Number(t) < 0) return null;
  return toCentavos(t);
};

function SettingsPanel() {
  const data = useQuery(api.admin.settings, { onDate: manilaToday() });
  const create = useMutation(api.admin.createSettingsVersion);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState<number | null>(null);

  if (!data) return <p className="text-muted">Loading…</p>;
  const current = data.versions.find((v) => v.version === data.inForceVersion) ?? data.versions[0];
  const s = current?.settings;
  const values =
    form ??
    (s
      ? {
          acceptWindowSeconds: String(s.queue.acceptWindowSeconds),
          freeSkipsPerDay: String(s.queue.freeSkipsPerDay),
          bookingFee: String(s.fees.bookingFee / 100),
          driverShareOfBookingFee: String(s.fees.driverShareOfBookingFee / 100),
          tourServiceFee: String(s.fees.tourServiceFee / 100),
          depositPercent: String(s.fees.depositPercent),
          cutoffTime: s.tours.cutoffTime,
          overtimePerHour: String(s.tours.overtimePerHour / 100),
          effectiveFrom: manilaToday(),
          approvalRef: "",
        }
      : {});
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...values, [k]: e.target.value });
  const input = (k: string, label: string, hint: string, type = "number") => (
    <label className="grid gap-1 text-sm font-semibold text-ink">
      {label}
      <input className={field} type={type} step="any" value={values[k] ?? ""} onChange={set(k)} />
      <span className="text-xs font-normal text-muted">{hint}</span>
    </label>
  );

  return (
    <div className="space-y-5">
      <Section title="New settings version" action={data.inForceVersion !== null ? <Pill tone="success">v{data.inForceVersion} in force today</Pill> : null}>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(null);
            void run(async () => {
              const r = await create({
                effectiveFrom: values.effectiveFrom!,
                approvalRef: values.approvalRef!,
                acceptWindowSeconds: Number(values.acceptWindowSeconds),
                freeSkipsPerDay: Number(values.freeSkipsPerDay),
                bookingFee: toCentavos(values.bookingFee!),
                driverShareOfBookingFee: toCentavos(values.driverShareOfBookingFee!),
                tourServiceFee: toCentavos(values.tourServiceFee!),
                depositPercent: Number(values.depositPercent),
                cutoffTime: values.cutoffTime!,
                overtimePerHour: toCentavos(values.overtimePerHour!),
              });
              setSaved(r.version);
              setForm(null);
            });
          }}
        >
          {input("bookingFee", "Booking fee (₱)", "Paid online by the tourist for each ride.")}
          {input("driverShareOfBookingFee", "Driver share of the fee (₱)", "Paid out to the driver; at most the booking fee.")}
          {input("tourServiceFee", "Tour service fee (₱)", "Paid online for tour packages.")}
          {input("depositPercent", "Advance deposit (%)", "Phase 2 advance bookings.")}
          {input("acceptWindowSeconds", "Accept window (seconds)", "10–120. TODA agreement.")}
          {input("freeSkipsPerDay", "Free skips per day", "0–10. Declines that keep the driver's place.")}
          {input("cutoffTime", "Tour cutoff", "Local time, HH:mm.", "text")}
          {input("overtimePerHour", "Overtime per started hour (₱)", "Charged only if the tourist confirms.")}
          {input("effectiveFrom", "Effective from", "Today or later.", "date")}
          {input("approvalRef", "Approval reference", "Ordinance or resolution number.", "text")}
          <div className="flex items-center gap-3 md:col-span-2">
            <button type="submit" disabled={pending || !values.approvalRef?.trim()} className={btn.primary}>
              Save as new version
            </button>
            {saved ? <span className="text-sm text-success">Saved as v{saved}. New quotes use it from its effective date.</span> : null}
          </div>
          {error ? (
            <div className="md:col-span-2">
              <Alert>{error}</Alert>
            </div>
          ) : null}
        </form>
      </Section>
      <Section title="Versions" count={data.versions.length}>
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-muted">
            <tr>
              <th className="py-1">Version</th>
              <th>From</th>
              <th>Approval</th>
              <th>Fee / driver</th>
              <th>Window / skips</th>
              <th>Cutoff / overtime</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.versions.map((v) => (
              <tr key={v.version}>
                <td className="py-2 font-bold">
                  v{v.version} {v.version === data.inForceVersion ? <Pill tone="success">in force</Pill> : null}
                </td>
                <td>{v.effectiveFrom}</td>
                <td>{v.approvalRef ?? "—"}</td>
                <td>
                  {peso(v.settings.fees.bookingFee)} / {peso(v.settings.fees.driverShareOfBookingFee)}
                </td>
                <td>
                  {v.settings.queue.acceptWindowSeconds}s / {v.settings.queue.freeSkipsPerDay}
                </td>
                <td>
                  {v.settings.tours.cutoffTime} / {peso(v.settings.tours.overtimePerHour)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

// ───────────────────────── Fare tables ─────────────────────────

function FaresPanel() {
  const data = useQuery(api.admin.fareTables, { onDate: manilaToday() });
  const createDraft = useMutation(api.admin.createFareDraft);
  const updateDraft = useMutation(api.admin.updateFareDraft);
  const approve = useMutation(api.admin.approveFareTable);
  const { error, pending, run } = useAction();
  const [edits, setEdits] = useState<Record<number, { effectiveFrom: string; fares: Record<string, string>; approvalRef: string }>>({});

  if (!data) return <p className="text-muted">Loading…</p>;
  const inForce = data.tables.find((t) => t.version === data.inForceVersion);
  const hasDraft = data.tables.some((t) => t.approvalRef === null);

  return (
    <div className="space-y-5">
      {error ? <Alert>{error}</Alert> : null}
      <Section
        title="Fare tables"
        count={data.tables.length}
        action={
          <button
            disabled={pending || hasDraft || !inForce}
            title={hasDraft ? "Finish or approve the open draft first" : undefined}
            className={btn.soft}
            onClick={() => void run(() => createDraft({ effectiveFrom: manilaToday(), entries: inForce!.entries.map((e) => ({ destinationSlug: e.destinationSlug, fare: e.fare })) }))}
          >
            New draft from v{data.inForceVersion}
          </button>
        }
      >
        <p className="mb-4 text-sm text-muted">A draft is never used for quotes. Once approved with the LGU reference, it is in force from its effective date.</p>
        <div className="space-y-4">
          {data.tables.map((t) => {
            const draft = t.approvalRef === null;
            const edit = edits[t.version] ?? { effectiveFrom: t.effectiveFrom, fares: Object.fromEntries(t.entries.map((e) => [e.destinationSlug, String(e.fare / 100)])), approvalRef: "" };
            const setEdit = (patch: Partial<typeof edit>) => setEdits({ ...edits, [t.version]: { ...edit, ...patch } });
            const fares = t.entries.map((e) => ({ destinationSlug: e.destinationSlug, fare: fareCentavos(edit.fares[e.destinationSlug]) }));
            const draftEntries = fares.every((f) => f.fare !== null) ? fares.map((f) => ({ destinationSlug: f.destinationSlug, fare: f.fare! })) : null;
            const saveDraft = async () => {
              if (!draftEntries) throw new Error("Enter a fare for every destination.");
              await updateDraft({ version: t.version, effectiveFrom: edit.effectiveFrom, entries: draftEntries });
            };
            return (
              <div key={t.version} className="rounded-card border border-line p-4">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="font-bold">v{t.version}</span>
                  {t.version === data.inForceVersion ? <Pill tone="success">in force today</Pill> : draft ? <Pill tone="warning">draft</Pill> : <Pill>approved</Pill>}
                  <span className="text-sm text-muted">
                    from {t.effectiveFrom} · {t.approvalRef ?? "not approved"}
                  </span>
                </div>
                <table className="w-full max-w-md text-sm">
                  <tbody className="divide-y divide-line">
                    {t.entries.map((e) => (
                      <tr key={e.destinationSlug}>
                        <td className="py-1.5">{e.destinationName}</td>
                        <td className="w-32 text-right">
                          {draft ? (
                            <input
                              aria-label={`Fare to ${e.destinationName} in pesos`}
                              className={`${field} h-8 text-right`}
                              type="number"
                              min="0"
                              value={edit.fares[e.destinationSlug] ?? ""}
                              onChange={(ev) => setEdit({ fares: { ...edit.fares, [e.destinationSlug]: ev.target.value } })}
                            />
                          ) : (
                            peso(e.fare)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {draft ? (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="grid gap-1 text-xs font-semibold">
                      Effective from
                      <input className={`${field} h-8`} type="date" value={edit.effectiveFrom} onChange={(ev) => setEdit({ effectiveFrom: ev.target.value })} />
                    </label>
                    <button disabled={pending || !draftEntries} className={btn.outline} onClick={() => void run(saveDraft)}>
                      Save draft
                    </button>
                    <label className="grid gap-1 text-xs font-semibold">
                      LGU approval reference
                      <input className={`${field} h-8`} placeholder="e.g. SB Ord. 2026-31" value={edit.approvalRef} onChange={(ev) => setEdit({ approvalRef: ev.target.value })} />
                    </label>
                    <button
                      disabled={pending || !draftEntries || !edit.approvalRef.trim()}
                      className={btn.primary}
                      title="Saves the fares and date shown, then approves them"
                      onClick={() =>
                        void run(async () => {
                          // Approve exactly what is on screen: save unsaved edits first.
                          await saveDraft();
                          await approve({ version: t.version, approvalRef: edit.approvalRef });
                        })
                      }
                    >
                      Save and mark approved
                    </button>
                  </div>
                ) : null}
                {draft && !draftEntries ? <p className="mt-2 text-xs text-danger">Enter a fare for every destination.</p> : null}
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

// ───────────────────────── Drivers ─────────────────────────

const DRIVER_TONE = { pending: "warning", approved: "success", suspended: "danger", rejected: "neutral" } as const;

function DriversPanel() {
  const drivers = useQuery(api.admin.drivers, {});
  const setStatus = useMutation(api.admin.setDriverStatus);
  const { error, pending, run } = useAction();
  if (!drivers) return <p className="text-muted">Loading…</p>;
  return (
    <Section title="Drivers" count={drivers.length}>
      {error ? <Alert>{error}</Alert> : null}
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-muted">
          <tr>
            <th className="py-1">Driver</th>
            <th>TODA no. / plate</th>
            <th>Status</th>
            <th>Rating</th>
            <th />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {drivers.map((d) => (
            <tr key={d._id}>
              <td className="py-2">
                <b>{d.name}</b> <span className="text-xs text-muted">@{d.username}</span>
                {!d.hasSmartphone ? <span className="ml-1 text-xs text-warning">· no smartphone</span> : null}
              </td>
              <td>
                {d.todaMemberNo} · {d.plate}
              </td>
              <td>
                <Pill tone={DRIVER_TONE[d.status]}>{d.status}</Pill>
              </td>
              <td>{d.tripCount > 0 ? `${d.rating.toFixed(1)} ★ · ${d.tripCount} trips` : "—"}</td>
              <td className="space-x-2 text-right">
                {d.status !== "approved" ? (
                  <button disabled={pending} className={btn.soft} onClick={() => void run(() => setStatus({ driverId: d._id, status: "approved" }))}>
                    {d.status === "suspended" ? "Reinstate" : "Approve"}
                  </button>
                ) : null}
                {d.status === "pending" ? (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: d._id, status: "rejected" }))}>
                    Reject
                  </button>
                ) : null}
                {d.status === "approved" ? (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: d._id, status: "suspended" }))}>
                    Suspend
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

// ───────────────────────── Resorts ─────────────────────────

function ResortsPanel() {
  const resorts = useQuery(api.admin.resorts, { onDate: manilaToday() });
  const setPermit = useMutation(api.admin.setResortPermit);
  const { error, pending, run } = useAction();
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  if (!resorts) return <p className="text-muted">Loading…</p>;
  return (
    <Section title="Resorts" count={resorts.length}>
      <p className="mb-3 text-sm text-muted">The tier follows the permit: a valid permit on file is Verified (online booking); in process or expired is Permit pending; none is Unverified (inquiry only).</p>
      {error ? <Alert>{error}</Alert> : null}
      <ul className="divide-y divide-line">
        {resorts.map((r) => {
          const date = expiry[r._id] ?? r.permit?.expiresOn ?? "";
          return (
            <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-52 flex-1">
                <b>{r.name}</b> <Pill tone={TIER_PILL[r.tier].tone}>{TIER_PILL[r.tier].label}</Pill>
                <span className="block text-xs text-muted">{r.permit ? `Permit ${r.permit.status === "on_file" ? "on file" : "in process"}${r.permit.expiresOn ? `, expires ${r.permit.expiresOn}` : ""}` : "No permit information"}</span>
              </span>
              <input aria-label={`Permit expiry for ${r.name}`} className={`${field} h-8 w-40`} type="date" value={date} onChange={(e) => setExpiry({ ...expiry, [r._id]: e.target.value })} />
              <button disabled={pending || !date} className={btn.soft} onClick={() => void run(() => setPermit({ resortId: r._id, permit: { status: "on_file", expiresOn: date } }))}>
                Permit on file
              </button>
              <button disabled={pending} className={btn.outline} onClick={() => void run(() => setPermit({ resortId: r._id, permit: { status: "in_process", expiresOn: null } }))}>
                In process
              </button>
              <button disabled={pending} className={btn.outline} onClick={() => void run(() => setPermit({ resortId: r._id, permit: null }))}>
                None
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

// ───────────────────────── Reports ─────────────────────────

function ReportsPanel() {
  const reports = useQuery(api.admin.reports, {});
  const resolve = useMutation(api.admin.resolveReport);
  const setStatus = useMutation(api.admin.setDriverStatus);
  const { error, pending, run } = useAction();
  if (!reports) return <p className="text-muted">Loading…</p>;
  return (
    <Section title="Reports" count={reports.filter((r) => r.status === "open").length}>
      {error ? <Alert>{error}</Alert> : null}
      {reports.length === 0 ? <p className="text-sm text-muted">No reports.</p> : null}
      <ul className="space-y-3">
        {reports.map((r) => (
          <li key={r._id} className={`rounded-card border p-4 ${r.status === "open" && r.serious ? "border-danger" : "border-line"}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Pill tone={r.serious ? "danger" : "warning"}>{r.categoryLabel}</Pill>
              <Pill tone={r.status === "open" ? "primary" : "neutral"}>{r.status}</Pill>
              <span className="text-muted">
                {new Date(r._creationTime).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })} · by {r.reporterFirstName}
                {r.tripCode ? ` · trip ${r.tripCode}` : ""}
              </span>
            </div>
            <p className="mt-2 text-sm">
              Driver <b>{r.driverName}</b> ({r.plate}) · {r.driverStatus}
            </p>
            {r.text ? <p className="mt-1 text-sm text-ink">“{r.text}”</p> : null}
            {r.photoUrls.length > 0 ? (
              <div className="mt-2 flex gap-2">
                {r.photoUrls.map((u) => (
                  // eslint-disable-next-line @next/next/no-img-element -- signed Convex storage URL; next/image would need remote config per deployment
                  <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Report photo" className="h-24 w-24 rounded-input object-cover" /></a>
                ))}
              </div>
            ) : null}
            {r.status === "open" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.driverStatus === "suspended" ? (
                  <button disabled={pending} className={btn.soft} onClick={() => void run(() => setStatus({ driverId: r.driverId as Id<"drivers">, status: "approved" }))}>
                    Reinstate driver
                  </button>
                ) : (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: r.driverId as Id<"drivers">, status: "suspended" }))}>
                    Suspend driver
                  </button>
                )}
                <button disabled={pending} className={btn.primary} onClick={() => void run(() => resolve({ reportId: r._id }))}>
                  Mark resolved
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ───────────────────────── Demo data (D-13) ─────────────────────────

function DemoPanel() {
  const status = useQuery(api.admin.demoStatus, {});
  const reset = useMutation(api.admin.resetDemo);
  const { error, pending, run } = useAction();
  const [done, setDone] = useState<string | null>(null);
  if (!status) return <p className="text-muted">Loading…</p>;
  return (
    <Section title="Reset demo data">
      <p className="text-sm text-muted">Deletes all bookings, reports, resort requests and settings changes and restores the starting demo state. Demo logins keep working; tourists who signed up by email start fresh.</p>
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      {done ? <p className="mt-3 text-sm text-success">{done}</p> : null}
      <button
        disabled={pending || !status.resetAllowed}
        className={`${btn.danger} mt-4`}
        onClick={() => {
          if (!window.confirm("Reset all demo data now? This cannot be undone.")) return;
          setDone(null);
          void run(async () => {
            const r = await reset({});
            setDone(`Demo data reset. ${r.relinked} demo logins kept.`);
          });
        }}
      >
        Reset demo data
      </button>
      {!status.resetAllowed ? <p className="mt-2 text-xs text-muted">Disabled on this deployment. Reset works locally and where DEMO_MODE=true (the hosted demo), never in production.</p> : null}
    </Section>
  );
}
