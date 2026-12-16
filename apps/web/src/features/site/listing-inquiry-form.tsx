"use client";

import { api } from "@kadao/backend/api";
import type { LeadListingKind } from "@kadao/core";
import { useMutation } from "convex/react";
import { CheckCircle2, Send } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { BotCheck, useBotCheck } from "@/components/bot-check";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/errors";
import { manilaToday } from "@/lib/format";
import { currentSource } from "@/lib/lead-tracking";
import { TENANT } from "@/lib/tenant";

const label = "grid gap-1 text-sm font-semibold text-ink";

/**
 * Free listings (G-02, decided 2026-12-14): "Ask Kadao to contact them for you". Kadao passes the details on
 * (by email, or an admin by hand); the business then messages or calls the tourist.
 */
export function ListingInquiryForm({ kind, listingId, name, className = "" }: {
  kind: LeadListingKind; listingId: string; name: string; className?: string;
}) {
  const submit = useMutation(api.listingInquiries.submit);
  const bot = useBotCheck("inquiry");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const today = manilaToday();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const f = new FormData(e.currentTarget);
    const value = (key: string) => String(f.get(key) ?? "").trim() || undefined;
    setPending(true);
    setError(null);
    try {
      const from = currentSource();
      await bot.pass(value("mobile") ?? "");
      await submit({
        tenantSlug: TENANT, kind, listingId,
        name: value("name") ?? "", mobile: value("mobile") ?? "", guests: Number(f.get("guests") ?? 0),
        dateFrom: value("dateFrom"), ...(kind === "resort" ? { dateTo: value("dateTo") } : { time: value("time") }),
        message: value("message"), consent: f.get("consent") === "on", website: value("website"),
        ...(from ? { source: from.source, medium: from.medium } : {}),
      });
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className={`flex gap-3 rounded-2xl bg-success-soft p-4 text-ink ${className}`}>
        <CheckCircle2 size={22} className="shrink-0 text-success" aria-hidden />
        <div>
          <p className="font-bold">Sent. Expect {name} to message or call you.</p>
          <p className="mt-1 text-sm">Kadao will pass your details to them. Keep your phone near you.</p>
        </div>
      </div>
    );
  }

  if (!open) {
    return (
      <section className={`rounded-2xl border border-line bg-white p-4 ${className}`}>
        <h2 className="font-bold text-ink">Ask Kadao to contact them for you</h2>
        <p className="mt-1 text-sm text-muted">Leave your name and number. Kadao passes them to {name}, and they message or call you.</p>
        <Button type="button" className="mt-3" onClick={() => setOpen(true)}><Send size={16} aria-hidden />Send an inquiry</Button>
      </section>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className={`grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 ${className}`}>
      <h2 className="font-bold text-ink sm:col-span-2">Ask {name} through Kadao</h2>
      <label className={label}>
        Your name
        <Input name="name" autoComplete="name" maxLength={80} required />
      </label>
      <label className={label}>
        Mobile number
        <Input name="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="09XX XXX XXXX" required />
      </label>
      <label className={label}>
        {kind === "resort" ? "Check-in" : "Date"} <span className="font-normal text-muted">(optional)</span>
        <DatePicker name="dateFrom" min={today} />
      </label>
      {kind === "resort" ? (
        <label className={label}>
          Check-out <span className="font-normal text-muted">(optional)</span>
          <DatePicker name="dateTo" min={today} />
        </label>
      ) : (
        <label className={label}>
          Time <span className="font-normal text-muted">(optional)</span>
          <Input name="time" type="time" />
        </label>
      )}
      <label className={label}>
        Guests
        <Input name="guests" type="number" min={1} max={100} defaultValue={2} required />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Message <span className="font-normal text-muted">(optional)</span>
        <Textarea name="message" className="h-24 py-2" maxLength={600} placeholder={kind === "resort" ? "Room type, budget, questions." : "Occasion, food you want, questions."} />
      </label>
      <label className="flex items-start gap-2 text-sm text-ink sm:col-span-2">
        <Checkbox name="consent" value="on" required className="mt-0.5" />
        <span>Kadao may share these details with {name}.</span>
      </label>
      {/* Left empty by people; a bot that fills in every field is dropped. */}
      <label aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <BotCheck {...bot.widget} className="sm:col-span-2" />
      {error ? <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-danger sm:col-span-2">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send inquiry"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <p className="text-xs text-muted sm:col-span-2">Kadao keeps your inquiry for 180 days, then deletes it.</p>
    </form>
  );
}
