"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { CheckCircle2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BotCheck, useBotCheck } from "@/components/bot-check";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/errors";
import { TENANT } from "@/lib/tenant";

import { LEAD_KINDS, type LeadKind } from "./lead-kinds";

/** What to tell Kadao in the message box, by kind. */
const HINT: Partial<Record<LeadKind, string>> = {
  rental: "Your vehicles (scooters, motorbikes, cars), how many, and where they are kept.",
  entertainment: "Your band or act, the music you play, and your usual fee.",
};

const label = "grid gap-1 text-sm font-semibold text-ink";

/**
 * Request access (decided 2026-12-13): drivers, boat operators, guides and businesses do not sign up themselves. They
 * send this form; Kadao calls them back and invites them or sets up their account.
 */
export function RequestAccessForm({ defaults, initialKind = "driver" }: { defaults?: { name?: string; phone?: string; email?: string }; initialKind?: LeadKind }) {
  const submit = useMutation(api.partnerLeads.submit);
  const bot = useBotCheck("request_access");
  const [kind, setKind] = useState<LeadKind>(initialKind);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<null | { already: boolean }>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      await bot.pass(String(f.get("phone") ?? ""));
      const result = await submit({
        tenantSlug: TENANT, kind,
        name: String(f.get("name") ?? ""), phone: String(f.get("phone") ?? ""),
        email: String(f.get("email") ?? "") || undefined, businessName: String(f.get("businessName") ?? "") || undefined,
        message: String(f.get("message") ?? ""), website: String(f.get("website") ?? "") || undefined,
      });
      setSent({ already: result.already });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className="flex gap-3 rounded-[2rem] bg-success-soft p-6 text-ink">
        <CheckCircle2 size={24} className="shrink-0 text-success" aria-hidden />
        <div>
          <p className="font-bold">{sent.already ? "We already have your request." : "Request sent. Thank you!"}</p>
          <p className="mt-1 text-sm">Kadao will call or text you soon to set up your account. You don&apos;t need to sign up yourself.</p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="grid gap-4 rounded-[2rem] border border-line bg-white p-6 shadow-soft sm:grid-cols-2">
      <label className={`${label} sm:col-span-2`}>
        I want to join as
        <Select value={kind} onValueChange={(v) => setKind(v as LeadKind)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {LEAD_KINDS.map((k) => <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>)}
        </SelectContent></Select>
      </label>
      <label className={label}>
        Your name
        <Input name="name" autoComplete="name" maxLength={80} required defaultValue={defaults?.name} />
      </label>
      <label className={label}>
        Mobile number
        <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="09XX XXX XXXX" required defaultValue={defaults?.phone} />
      </label>
      <label className={label}>
        Email <span className="font-normal text-muted">(optional, for your invite)</span>
        <Input name="email" type="email" autoComplete="email" maxLength={254} defaultValue={defaults?.email} />
      </label>
      <label className={label}>
        {kind === "boat" ? "Boat name" : kind === "entertainment" ? "Band or act name" : "Business name"} <span className="font-normal text-muted">(optional)</span>
        <Input name="businessName" maxLength={120} />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Tell us a little <span className="font-normal text-muted">(optional)</span>
        <Textarea name="message" className="h-28 py-2" maxLength={1500} placeholder={HINT[kind] ?? "Where you operate, your vehicle or place, the best time to call."} />
      </label>
      {/* Left empty by people; a bot that fills in every field is dropped. */}
      <label aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <BotCheck {...bot.widget} className="sm:col-span-2" />
      {error ? <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-danger sm:col-span-2">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Sending…" : "Request access"}</Button>
        <p className="text-xs text-muted">We use these details only to contact you about working with Kadao.</p>
      </div>
    </form>
  );
}
