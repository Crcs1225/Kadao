"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { extrasForm, extrasRequest, extrasStep, OVERTIME_CHOICES, overtimeStep, type AskStep, type ExtrasRates, type ExtrasTrip } from "@kadao/core";
import { useSubmit } from "@kadao/ui/use-submit";
import { useMutation } from "convex/react";
import { Clock } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { pesoExact } from "@/lib/format";

/** Draws the steps of asking the passenger for more cash; the words and rules are in packages/core driverDay.ts. */
function AskCard({ step, open, onOpen, children }: { step: AskStep; open: boolean; onOpen: () => void; children: ReactNode }) {
  if (step.confirmed !== null) return <p className="mt-4 rounded-2xl bg-primary-soft p-3 font-bold text-primary">{step.confirmed}</p>;
  if (open) return <div className="mt-4 space-y-3 rounded-2xl border border-line p-4">{children}</div>;
  return (
    <div className="mt-4 space-y-2">
      {step.waiting ? (
        <div className="rounded-2xl bg-warning-soft p-3">
          <p className="font-bold text-warning">{step.waiting.title}</p>
          <p className="text-xs text-muted">{step.waiting.note}</p>
        </div>
      ) : null}
      {step.declined ? <p className="text-sm text-danger">{step.declined}</p> : null}
      <Button type="button" onClick={onOpen} variant="outline" size="lg"><Clock size={16} aria-hidden /> {step.ask}</Button>
    </div>
  );
}

function MinuteChoices({ name, legend, choices, value, onChange }: { name: string; legend: string; choices: { minutes: number; label: string }[]; value: number; onChange: (minutes: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map(({ minutes, label }) => (
          <label key={minutes} className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-primary ${minutes === value ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
            <input type="radio" name={name} checked={minutes === value} onChange={() => onChange(minutes)} className="sr-only" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** D-07: ask for time past the cutoff (optionally one more stop). The tourist must confirm it. */
export function OvertimeControls({ bookingId, overtime, cutoff }: { bookingId: Id<"bookings">; overtime: Parameters<typeof overtimeStep>[0]; cutoff: string }) {
  const propose = useMutation(api.tours.proposeOvertime);
  const { pending, error, run } = useSubmit(errorText);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [stop, setStop] = useState("");
  const send = async () => {
    if (await run("ask", () => propose({ bookingId, minutesPastCutoff: minutes, extraStop: stop.trim() || null }))) setOpen(false);
  };
  return (
    <AskCard step={overtimeStep(overtime, cutoff)} open={open} onOpen={() => setOpen(true)}>
      <MinuteChoices name="overtime-minutes" legend={`Minutes past ${cutoff}`} choices={OVERTIME_CHOICES.map((m) => ({ minutes: m, label: `${m} min` }))} value={minutes} onChange={setMinutes} />
      <Input className="min-h-11 rounded-2xl px-4" aria-label="Extra stop (optional)" placeholder="Extra stop (optional)" maxLength={80} value={stop} onChange={(e) => setStop(e.target.value)} />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex gap-2">
        <Button type="button" onClick={() => setOpen(false)} disabled={pending} variant="outline" size="lg">Cancel</Button>
        <Button type="button" onClick={() => void send()} disabled={pending} size="lg">{pending ? "Sending…" : "Ask the tourist"}</Button>
      </div>
    </AskCard>
  );
}

/**
 * R-18: waiting past the free time (two-way), or overtime and extra km (day tours), at the rates saved with
 * the booking. It is cash to collect only after the passenger confirms this exact amount.
 */
export function ExtrasControls({ bookingId, tripType, extras, rates }: { bookingId: Id<"bookings">; tripType: ExtrasTrip; extras: Parameters<typeof extrasStep>[0]; rates: ExtrasRates }) {
  const propose = useMutation(api.charterExtras.propose);
  const { pending, error, run } = useSubmit(errorText);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [km, setKm] = useState("");
  const form = extrasForm(tripType, rates);
  const { ask, amount } = extrasRequest(tripType, rates, minutes, km);
  const send = async () => {
    if (await run("ask", () => propose({ bookingId, ...ask }))) setOpen(false);
  };
  return (
    <AskCard step={extrasStep(extras, tripType)} open={open} onOpen={() => setOpen(true)}>
      <MinuteChoices name="extras-minutes" legend={form.time} choices={form.choices} value={minutes} onChange={setMinutes} />
      <p className="text-xs text-muted">{form.timeRate}</p>
      {form.km ? (
        <label className="grid gap-1 text-sm font-semibold text-ink">
          {form.km.label}
          <Input className="min-h-11 rounded-2xl px-4" inputMode="decimal" maxLength={5} value={km} onChange={(e) => setKm(e.target.value)} />
          <span className="text-xs font-normal text-muted">{form.km.rate}</span>
        </label>
      ) : null}
      {amount !== null ? <p className="font-bold text-ink">The passenger is asked for {pesoExact(amount)} in cash.</p> : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex gap-2">
        <Button type="button" onClick={() => setOpen(false)} disabled={pending} variant="outline" size="lg">Cancel</Button>
        <Button type="button" onClick={() => void send()} disabled={pending || amount === null} size="lg">{pending ? "Sending…" : "Ask the passenger"}</Button>
      </div>
    </AskCard>
  );
}
