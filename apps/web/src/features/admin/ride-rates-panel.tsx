"use client";

import { api } from "@kadao/backend/api";
import { rateCardProblems, VEHICLE_LABEL, VEHICLE_TYPES, type LandVehicle, type RateCard, type VehicleRates } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { SetupSteps } from "./setup-steps";
import { useAction } from "./use-action";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TENANT } from "@/lib/tenant";

/**
 * Kadao's ride prices (private charters, decided 2026-12-07). Everyone on the admin team can read
 * them; only the Super Admin publishes a new version. Booked rides keep the price they were booked at.
 */
export function RideRatesPanel() {
  const profile = useQuery(api.me.profile, {});
  const current = useQuery(api.rideRates.current, { tenantSlug: TENANT });
  if (profile === undefined || current === undefined) return <p className="text-sm text-muted">Loading…</p>;
  if (current === null) return <Alert>Rides are not open in this town.</Alert>;
  const canEdit = profile?.activeRole === "super_admin";
  return (
    <div className="space-y-6">
      <SetupSteps here="rates" />
      {canEdit ? <RateEditor key={current.version} version={current.version} card={current.card} /> : <RateSummary version={current.version} card={current.card} />}
      {canEdit ? <RateVersions /> : null}
    </div>
  );
}

function RateSummary({ version, card }: { version: number; card: RateCard }) {
  return (
    <Section variant="admin" title={version ? `Ride rates · version ${version}, in use` : "Ride rates · suggested prices, not published yet"}>
      <p className="mb-4 text-sm text-muted">Only the Super Admin changes these. Book at least {card.minLeadMinutes} minutes ahead, up to {card.bookAheadDays} days; road distance = straight line × {card.roadFactor}.</p>
      <div className="grid gap-4 lg:grid-cols-3">
        {VEHICLE_TYPES.map((type) => {
          const r = card.vehicles[type];
          return (
            <div key={type} className="rounded-2xl border border-line bg-white p-4 text-sm">
              <div className="mb-2 flex items-center justify-between"><p className="font-bold text-ink">{VEHICLE_LABEL[type]}</p><Pill tone={r.enabled ? "success" : "neutral"}>{r.enabled ? "Bookable" : "Coming soon"}</Pill></div>
              <p>{pesoExact(r.baseFare)} for the first {r.baseKm} km, then {pesoExact(r.perKm)}/km (minimum {pesoExact(r.minimumFare)})</p>
              <p>Two-way: double, {r.waitingFreeMinutes} min free waiting, then {pesoExact(r.waitingPerHour)}/h</p>
              <p>Half day: {pesoExact(r.halfDay.price)} · {r.halfDay.hours} h · {r.halfDay.includedKm} km</p>
              <p>Whole day: {pesoExact(r.wholeDay.price)} · {r.wholeDay.hours} h · {r.wholeDay.includedKm} km</p>
              <p className="text-muted">Overtime {pesoExact(r.overtimePerHour)}/h · extra km {pesoExact(r.extraKm)}</p>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

type MoneyKey = "baseFare" | "perKm" | "minimumFare" | "waitingPerHour" | "overtimePerHour" | "extraKm";
const MONEY: { key: MoneyKey; label: string }[] = [
  { key: "baseFare", label: "Base fare (₱)" },
  { key: "perKm", label: "Per km after base (₱)" },
  { key: "minimumFare", label: "Minimum fare (₱)" },
  { key: "waitingPerHour", label: "Two-way waiting, per hour (₱)" },
  { key: "overtimePerHour", label: "Overtime, per hour (₱)" },
  { key: "extraKm", label: "Extra km (₱)" },
];

const toPesos = (c: number) => String(c / 100);
const toCentavos = (p: string) => Math.round(Number(p) * 100);

function RateEditor({ version, card: initial }: { version: number; card: RateCard }) {
  const publish = useMutation(api.rideRates.publish);
  const { error, pending, run } = useAction();
  const [card, setCard] = useState<RateCard>(initial);
  const [done, setDone] = useState<string | null>(null);
  const problems = rateCardProblems(card);
  const changed = JSON.stringify(card) !== JSON.stringify(initial);
  // The suggested prices can be published as they are: until a first version exists, no ride can be booked.
  const ready = (changed || version === 0) && problems.length === 0;
  const setVehicle = (type: LandVehicle, patch: Partial<VehicleRates>) =>
    setCard((c) => ({ ...c, vehicles: { ...c.vehicles, [type]: { ...c.vehicles[type], ...patch } } }));
  const num = (value: string) => (value === "" ? Number.NaN : Number(value));

  return (
    <Section variant="admin" title={version ? `Ride rates · version ${version}, in use` : "Ride rates · suggested prices, not published yet"}>
      {version ? null : <p role="status" className="mb-4 rounded-input bg-warning-soft p-3 text-sm text-ink"><strong>Tourists cannot book rides yet.</strong> Check the prices below, change what you need, then press “Publish these rates” at the bottom.</p>}
      <p className="mb-4 text-sm text-muted">Kadao&apos;s own prices for private rides. Publishing makes a new version: new bookings use it at once, booked rides keep their price. Every version is in the activity log.</p>
      <form className="space-y-6" onSubmit={(e) => {
        e.preventDefault();
        setDone(null);
        void run(async () => {
          const next = await publish({ card, expectedVersion: version });
          setDone(`Published version ${next}.`);
        });
      }}>
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-semibold">Book at least (minutes ahead)<Input type="number" min={0} max={1440} value={card.minLeadMinutes} onChange={(e) => setCard({ ...card, minLeadMinutes: num(e.target.value) })} /></label>
          <label className="grid gap-1 text-sm font-semibold">Book up to (days ahead)<Input type="number" min={1} max={90} value={card.bookAheadDays} onChange={(e) => setCard({ ...card, bookAheadDays: num(e.target.value) })} /></label>
          <label className="grid gap-1 text-sm font-semibold">Road factor (1–2)<Input type="number" step="0.05" min={1} max={2} value={card.roadFactor} onChange={(e) => setCard({ ...card, roadFactor: num(e.target.value) })} />
            <span className="text-xs font-normal text-muted">Road km = straight-line km × this.</span></label>
        </fieldset>
        <div className="grid gap-4 xl:grid-cols-3">
          {VEHICLE_TYPES.map((type) => {
            const r = card.vehicles[type];
            return (
              <fieldset key={type} disabled={pending} className="grid gap-3 rounded-2xl border border-line bg-white p-4">
                <legend className="px-1 font-bold text-ink">{VEHICLE_LABEL[type]}</legend>
                <label className="flex items-center gap-2 text-sm font-semibold"><Checkbox checked={r.enabled} onCheckedChange={(checked) => setVehicle(type, { enabled: checked === true })} /> Bookable (off = &quot;coming soon&quot;)</label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1 text-sm font-semibold">Seats<Input type="number" min={1} max={20} value={r.seats} onChange={(e) => setVehicle(type, { seats: num(e.target.value) })} /></label>
                  <label className="grid gap-1 text-sm font-semibold">Base covers (km)<Input type="number" step="0.5" min={0} value={r.baseKm} onChange={(e) => setVehicle(type, { baseKm: num(e.target.value) })} /></label>
                  <label className="grid gap-1 text-sm font-semibold">Free waiting (min)<Input type="number" min={0} value={r.waitingFreeMinutes} onChange={(e) => setVehicle(type, { waitingFreeMinutes: num(e.target.value) })} /></label>
                  {MONEY.map(({ key, label }) => (
                    <label key={key} className="grid gap-1 text-sm font-semibold">{label}<Input type="number" min={0} step="1" value={toPesos(r[key])} onChange={(e) => setVehicle(type, { [key]: toCentavos(e.target.value) })} /></label>
                  ))}
                </div>
                {(["halfDay", "wholeDay"] as const).map((pkg) => (
                  <div key={pkg} className="grid grid-cols-3 gap-2">
                    <label className="grid gap-1 text-xs font-semibold">{pkg === "halfDay" ? "Half day" : "Whole day"} (₱)<Input type="number" min={0} value={toPesos(r[pkg].price)} onChange={(e) => setVehicle(type, { [pkg]: { ...r[pkg], price: toCentavos(e.target.value) } })} /></label>
                    <label className="grid gap-1 text-xs font-semibold">Hours<Input type="number" min={1} max={24} value={r[pkg].hours} onChange={(e) => setVehicle(type, { [pkg]: { ...r[pkg], hours: num(e.target.value) } })} /></label>
                    <label className="grid gap-1 text-xs font-semibold">Km included<Input type="number" min={0} value={r[pkg].includedKm} onChange={(e) => setVehicle(type, { [pkg]: { ...r[pkg], includedKm: num(e.target.value) } })} /></label>
                  </div>
                ))}
              </fieldset>
            );
          })}
        </div>
        {changed && problems.length ? <Alert>{problems.join(" ")}</Alert> : null}
        {error ? <Alert>{error}</Alert> : null}
        {done ? <p role="status" className="text-sm font-semibold text-success">{done}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !ready}>{pending ? "Publishing…" : version ? "Publish new rates" : "Publish these rates"}</Button>
          <Button type="button" variant="outline" disabled={pending || !changed} onClick={() => setCard(initial)}>Undo changes</Button>
        </div>
      </form>
    </Section>
  );
}

function RateVersions() {
  const versions = useQuery(api.rideRates.versions, {});
  if (!versions?.length) return null;
  return (
    <Section variant="admin" title="Published versions">
      <ul className="space-y-1 text-sm">
        {versions.map((v) => <li key={v.version}>Version {v.version} · {manilaDateTime(v.publishedAt)} · {v.publishedBy}</li>)}
      </ul>
    </Section>
  );
}
