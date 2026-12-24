"use client";

import { api } from "@kadao/backend/api";
import { rateCardProblems, VEHICLE_LABEL, VEHICLE_TYPES, type LandVehicle, type RateCard, type VehicleRates } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { useConfirm } from "@/components/ui/confirm-dialog";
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
    <Section variant="admin" title={version ? "Ride prices in use" : "Suggested ride prices, not published yet"}>
      <p className="mb-4 text-sm text-muted">Only a Super Admin can change these. Tourists book at least {card.minLeadMinutes} minutes and at most {card.bookAheadDays} days ahead.</p>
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
  { key: "perKm", label: "Each km after that (₱)" },
  { key: "minimumFare", label: "Minimum fare (₱)" },
  { key: "waitingPerHour", label: "Waiting, per hour (₱)" },
  { key: "overtimePerHour", label: "Extra hour (₱)" },
  { key: "extraKm", label: "Extra km (₱)" },
];

/**
 * A number field that keeps what you type. The form holds numbers, so a half-typed "12." or an emptied field would
 * otherwise jump to another number (an emptied price became ₱0).
 */
export function NumberField({ value, onValue, ...props }: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & { value: number; onValue: (value: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const typed = text === null || text.trim() === "" ? Number.NaN : Number(text);
  // "Undo changes" and a new version set the number from outside: then the typed text no longer counts.
  const mine = text !== null && (typed === value || (Number.isNaN(typed) && Number.isNaN(value)));
  return <Input {...props} type="number" inputMode="decimal" value={mine ? text : Number.isNaN(value) ? "" : String(value)}
    onChange={(event) => { const next = event.target.value; setText(next); onValue(next.trim() === "" ? Number.NaN : Number(next)); }} />;
}

function RateEditor({ version, card: initial }: { version: number; card: RateCard }) {
  const publish = useMutation(api.rideRates.publish);
  const { error, pending, run } = useAction();
  const confirm = useConfirm();
  const [card, setCard] = useState<RateCard>(initial);
  const [done, setDone] = useState<string | null>(null);
  const problems = rateCardProblems(card);
  const changed = JSON.stringify(card) !== JSON.stringify(initial);
  // The suggested prices can be published as they are: until a first version exists, no ride can be booked.
  const ready = (changed || version === 0) && problems.length === 0;
  const setVehicle = (type: LandVehicle, patch: Partial<VehicleRates>) =>
    setCard((c) => ({ ...c, vehicles: { ...c.vehicles, [type]: { ...c.vehicles[type], ...patch } } }));

  return (
    <Section variant="admin" title={version ? "Ride prices in use" : "Suggested ride prices, not published yet"}>
      {version ? null : <p role="status" className="mb-4 rounded-input bg-warning-soft p-3 text-sm text-ink"><strong>Tourists cannot book rides yet.</strong> Check the prices below, change what you need, then press “Publish these prices” at the bottom.</p>}
      <p className="mb-4 text-sm text-muted">New bookings use a new price at once. Rides already booked keep their price.</p>
      <form className="space-y-6" onSubmit={(e) => {
        e.preventDefault();
        setDone(null);
        void (async () => {
          const open = VEHICLE_TYPES.filter((type) => card.vehicles[type].enabled).map((type) => VEHICLE_LABEL[type]);
          if (!await confirm({
            title: "Publish these ride prices?",
            body: `New bookings use them at once. Tourists can book: ${open.join(", ") || "nothing (every vehicle is off)"}.`,
            confirmLabel: "Publish prices",
          })) return;
          await run(async () => {
            await publish({ card, expectedVersion: version });
            setDone("Published. New bookings use these prices now.");
          });
        })();
      }}>
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-semibold">Book at least this many minutes ahead<NumberField min={0} max={1440} value={card.minLeadMinutes} onValue={(minLeadMinutes) => setCard({ ...card, minLeadMinutes })} /></label>
          <label className="grid gap-1 text-sm font-semibold">Book at most this many days ahead<NumberField min={1} max={90} value={card.bookAheadDays} onValue={(bookAheadDays) => setCard({ ...card, bookAheadDays })} /></label>
          <label className="grid gap-1 text-sm font-semibold">Road factor (1 to 2)<NumberField step="0.05" min={1} max={2} value={card.roadFactor} onValue={(roadFactor) => setCard({ ...card, roadFactor })} />
            <span className="text-xs font-normal text-muted">Roads are longer than a straight line. 1.3 adds 30% to the distance.</span></label>
        </fieldset>
        <div className="grid gap-4 xl:grid-cols-3">
          {VEHICLE_TYPES.map((type) => {
            const r = card.vehicles[type];
            return (
              <fieldset key={type} disabled={pending} className="grid gap-3 rounded-2xl border border-line bg-white p-4">
                <legend className="px-1 font-bold text-ink">{VEHICLE_LABEL[type]}</legend>
                <label className="flex items-center gap-2 text-sm font-semibold"><Checkbox checked={r.enabled} onCheckedChange={(checked) => setVehicle(type, { enabled: checked === true })} /> Tourists can book it</label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1 text-sm font-semibold">Seats<NumberField min={1} max={20} value={r.seats} onValue={(seats) => setVehicle(type, { seats })} /></label>
                  <label className="grid gap-1 text-sm font-semibold">Km in the base fare<NumberField step="0.5" min={0} value={r.baseKm} onValue={(baseKm) => setVehicle(type, { baseKm })} /></label>
                  <label className="grid gap-1 text-sm font-semibold">Free waiting (min)<NumberField min={0} value={r.waitingFreeMinutes} onValue={(waitingFreeMinutes) => setVehicle(type, { waitingFreeMinutes })} /></label>
                  {MONEY.map(({ key, label }) => (
                    <label key={key} className="grid gap-1 text-sm font-semibold">{label}<NumberField min={0} step="0.01" value={r[key] / 100} onValue={(pesos) => setVehicle(type, { [key]: Math.round(pesos * 100) })} /></label>
                  ))}
                </div>
                {(["halfDay", "wholeDay"] as const).map((pkg) => (
                  <div key={pkg} className="grid grid-cols-3 gap-2">
                    <label className="grid gap-1 text-xs font-semibold">{pkg === "halfDay" ? "Half day" : "Whole day"} (₱)<NumberField min={0} step="0.01" value={r[pkg].price / 100} onValue={(pesos) => setVehicle(type, { [pkg]: { ...r[pkg], price: Math.round(pesos * 100) } })} /></label>
                    <label className="grid gap-1 text-xs font-semibold">Hours<NumberField min={1} max={24} value={r[pkg].hours} onValue={(hours) => setVehicle(type, { [pkg]: { ...r[pkg], hours } })} /></label>
                    <label className="grid gap-1 text-xs font-semibold">Km included<NumberField min={0} value={r[pkg].includedKm} onValue={(includedKm) => setVehicle(type, { [pkg]: { ...r[pkg], includedKm } })} /></label>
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
          <Button type="submit" disabled={pending || !ready}>{pending ? "Publishing…" : version ? "Publish new prices" : "Publish these prices"}</Button>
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
    <Section variant="admin" title="Older prices">
      <ul className="space-y-1 text-sm">
        {versions.map((v) => <li key={v.version}>Version {v.version}, published {manilaDateTime(v.publishedAt)} by {v.publishedBy}</li>)}
      </ul>
    </Section>
  );
}
