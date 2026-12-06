"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";

import { errorText } from "@/lib/errors";

const field = "min-h-11 w-full rounded-2xl border border-line bg-white px-4 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/20";
const label = "grid gap-1 text-sm font-semibold text-ink";

function Panel({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl rounded-[2rem] border border-line bg-white p-6 shadow-soft sm:p-8">
      <h1 className="text-2xl font-extrabold text-ink">{title}</h1>
      <p className="mt-2 text-sm text-muted">{intro}</p>
      <div className="mt-6">{children}</div>
    </div>
  );
}

function useSubmit(run: () => Promise<unknown>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    pending, error,
    onSubmit: async (e: FormEvent) => {
      e.preventDefault();
      setPending(true);
      setError(null);
      try {
        await run();
      } catch (err) {
        setError(errorText(err));
        setPending(false);
      }
    },
  };
}

/** A driver account without driver details (for example after accepting an invitation). */
export function DriverRegistration() {
  const register = useMutation(api.dispatch.registerDriver);
  const [toda, setToda] = useState("");
  const [plate, setPlate] = useState("");
  const [vehicle, setVehicle] = useState<"tricycle" | "motorbike">("tricycle");
  const [smartphone, setSmartphone] = useState(true);
  const { pending, error, onSubmit } = useSubmit(() => register({ todaMemberNo: toda, plate, vehicle, hasSmartphone: smartphone }));
  return (
    <Panel title="Add your driver details" intro="The Kadao admin checks them with your TODA before you can join the queue.">
      <form className="space-y-4" onSubmit={(e) => void onSubmit(e)}>
        <label className={label}>TODA member number<input className={field} value={toda} onChange={(e) => setToda(e.target.value)} maxLength={40} required /></label>
        <label className={label}>Plate number<input className={field} value={plate} onChange={(e) => setPlate(e.target.value)} maxLength={20} required /></label>
        <label className={label}>Vehicle
          <select className={field} value={vehicle} onChange={(e) => setVehicle(e.target.value as "tricycle" | "motorbike")}>
            <option value="tricycle">Tricycle</option>
            <option value="motorbike">Motorbike</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={smartphone} onChange={(e) => setSmartphone(e.target.checked)} /> I use a smartphone for trips</label>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <button type="submit" disabled={pending || !toda.trim() || !plate.trim()} className="min-h-11 w-full rounded-full bg-primary px-6 font-bold text-white disabled:opacity-50">
          {pending ? "Sending…" : "Send for verification"}
        </button>
      </form>
    </Panel>
  );
}

/** A guide account without a guide profile (for example after accepting an invitation). */
export function GuideRegistration() {
  const register = useMutation(api.guides.register);
  const [bio, setBio] = useState("");
  const [specialties, setSpecialties] = useState("");
  const [hourly, setHourly] = useState("");
  const rate = Math.round(Number(hourly) * 100);
  const { pending, error, onSubmit } = useSubmit(() => register({
    bio, specialties: specialties.split(",").map((s) => s.trim()).filter(Boolean), hourlyRate: rate,
  }));
  return (
    <Panel title="Set up your guide profile" intro="Then add your LGU certificate. The Kadao admin verifies it before tourists can book you.">
      <form className="space-y-4" onSubmit={(e) => void onSubmit(e)}>
        <label className={label}>About you<textarea className={`${field} min-h-24 py-3`} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} required /></label>
        <label className={label}>Specialties (comma-separated, up to 5)<input className={field} value={specialties} onChange={(e) => setSpecialties(e.target.value)} placeholder="e.g. Caves, Island hopping" /></label>
        <label className={label}>Hourly rate (₱)<input className={field} type="number" min="1" step="1" value={hourly} onChange={(e) => setHourly(e.target.value)} required /></label>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <button type="submit" disabled={pending || bio.trim().length < 10 || !(rate > 0)} className="min-h-11 w-full rounded-full bg-primary px-6 font-bold text-white disabled:opacity-50">
          {pending ? "Saving…" : "Save and continue"}
        </button>
      </form>
    </Panel>
  );
}
