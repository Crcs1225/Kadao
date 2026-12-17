"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";

import { errorText } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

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

/**
 * A driver account without driver details (for example after accepting an invitation). Drivers are
 * independent operators under contract with Kadao (2026-12-07): tricycles for now.
 */
export function DriverRegistration() {
  const register = useMutation(api.dispatch.registerDriver);
  const [licenseNo, setLicenseNo] = useState("");
  const [registrationNo, setRegistrationNo] = useState("");
  const [plate, setPlate] = useState("");
  const [seats, setSeats] = useState("4");
  const [smartphone, setSmartphone] = useState(true);
  const [accepted, setAccepted] = useState(false);
  const { pending, error, onSubmit } = useSubmit(() => register({
    licenseNo, registrationNo, plate, vehicle: "tricycle", seats: Number(seats), hasSmartphone: smartphone, acceptTerms: true,
  }));
  return (
    <Panel title="Add your driver details" intro="The Kadao admin checks your driver's license and vehicle papers (OR/CR) before you can receive rides.">
      <form className="space-y-4" onSubmit={(e) => void onSubmit(e)}>
        <label className={label}>Driver&apos;s license number<Input value={licenseNo} onChange={(e) => setLicenseNo(e.target.value)} maxLength={20} placeholder="e.g. N01-23-456789" required /></label>
        <label className={label}>OR/CR number (vehicle registration)<Input value={registrationNo} onChange={(e) => setRegistrationNo(e.target.value)} maxLength={30} required /></label>
        <label className={label}>Plate number<Input value={plate} onChange={(e) => setPlate(e.target.value)} maxLength={20} required /></label>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold text-ink">Vehicle</legend>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <span className="rounded-2xl border border-primary bg-primary-soft px-3 py-2 text-center font-bold text-primary">Tricycle</span>
            <span className="rounded-2xl border border-line px-3 py-2 text-center text-muted">Motorcycle<span className="block text-[11px]">Coming soon</span></span>
            <span className="rounded-2xl border border-line px-3 py-2 text-center text-muted">Car<span className="block text-[11px]">Coming soon</span></span>
          </div>
        </fieldset>
        <label className={label}>Passenger seats<Input type="number" min={1} max={20} value={seats} onChange={(e) => setSeats(e.target.value)} required /></label>
        <label className="flex items-center gap-2 text-sm text-ink"><Checkbox checked={smartphone} onCheckedChange={(checked) => setSmartphone(checked === true)} /> I use a smartphone for trips</label>
        <label className="flex items-start gap-2 rounded-2xl border border-line p-3 text-sm text-ink">
          <Checkbox className="mt-0.5" checked={accepted} onCheckedChange={(checked) => setAccepted(checked === true)} />
          <span>I agree to Kadao&apos;s driver terms: every ride is private, so I take no other passengers on a booked ride, I charge only the price in the app, and extras only when the passenger agrees in the app. Breaking these terms can end my contract.</span>
        </label>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" disabled={pending || !accepted || !licenseNo.trim() || !registrationNo.trim() || !plate.trim()} className="min-h-11 w-full rounded-full px-6">
          {pending ? "Sending…" : "Send for verification"}
        </Button>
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
    <Panel title="Set up your guide profile" intro="The Kadao admin approves your profile before tourists can book you. If you have an LGU certificate, add it after this to get the LGU-certified badge.">
      <form className="space-y-4" onSubmit={(e) => void onSubmit(e)}>
        <label className={label}>About you<Textarea className="min-h-24 py-3" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} required /></label>
        <label className={label}>Specialties (comma-separated, up to 5)<Input value={specialties} onChange={(e) => setSpecialties(e.target.value)} placeholder="e.g. Caves, Island hopping" /></label>
        <label className={label}>Hourly rate (₱)<Input type="number" min="1" step="1" value={hourly} onChange={(e) => setHourly(e.target.value)} required /></label>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" disabled={pending || bio.trim().length < 10 || !(rate > 0)} className="min-h-11 w-full rounded-full px-6">
          {pending ? "Saving…" : "Save and continue"}
        </Button>
      </form>
    </Panel>
  );
}
