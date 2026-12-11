"use client";

import { api } from "@kadao/backend/api";
import { formatOpeningHours, openingHoursValid, WEEKDAYS, type OpeningHours } from "@kadao/core";
import { useMutation } from "convex/react";
import { useState } from "react";

import { Alert, Section } from "@/components/ui/console-ui";
import { useAction } from "@/features/admin/use-action";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const DEFAULT_HOURS: OpeningHours = { open: "10:00", close: "21:00", closedDays: [] };

/** Weekly opening hours. Once saved, customers can only pre-order for times inside them. */
export function HoursSection({ hours }: { hours: OpeningHours | null }) {
  const save = useMutation(api.restaurants.updateHours);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<OpeningHours>(hours ?? DEFAULT_HOURS);
  const [saved, setSaved] = useState(false);
  const set = (h: OpeningHours) => { setForm(h); setSaved(false); };
  const valid = openingHoursValid(form);
  const toggle = (d: number) => set({ ...form, closedDays: form.closedDays.includes(d) ? form.closedDays.filter((x) => x !== d) : [...form.closedDays, d] });
  return (
    <Section title="Opening hours">
      <p className="mb-4 text-sm text-muted">
        {hours ? "Customers can pre-order only for times you are open." : "Set your hours so customers cannot pre-order for a time you are closed. Until then any time is accepted."}
      </p>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm font-semibold text-ink">Opens<Input type="time" className="mt-1 w-36" value={form.open} onChange={(e) => set({ ...form, open: e.target.value })} /></label>
        <label className="block text-sm font-semibold text-ink">Closes<Input type="time" className="mt-1 w-36" value={form.close} onChange={(e) => set({ ...form, close: e.target.value })} /></label>
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-ink">Closed on</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WEEKDAYS.map((name, d) => (
            <label key={name} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm font-semibold ${form.closedDays.includes(d) ? "border-danger bg-danger/10 text-danger" : "border-line text-ink"}`}>
              <input type="checkbox" className="sr-only" checked={form.closedDays.includes(d)} onChange={() => toggle(d)} />
              {name.slice(0, 3)}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-sm text-muted">{valid ? <>Shown to customers as <span className="font-semibold text-ink">{formatOpeningHours(form)}</span>.</> : <span className="text-danger">Closing time must be after opening time, and you must be open at least one day.</span>}</p>
      <div className="mt-4 flex items-center gap-3">
        <Button type="button" disabled={pending || !valid} onClick={() => void run(async () => { await save({ hours: form }); setSaved(true); })}>
          {pending ? "Saving…" : "Save hours"}
        </Button>
        {saved ? <span role="status" className="text-sm text-success">Saved.</span> : null}
      </div>
    </Section>
  );
}
