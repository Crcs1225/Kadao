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
 * (by email, or an admin by hand); the business then messages or calls the tourist. For a free-listed driver
 * (2026-12-17) staff call the driver and answer the tourist themselves.
 */
export function ListingInquiryForm({ kind, listingId, name, className = "" }: {
  kind: LeadListingKind | "driver"; listingId: string; name: string; className?: string;
}) {
  const submit = useMutation(api.listingInquiries.submit);
  const bot = useBotCheck("inquiry");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const today = manilaToday();
  const ride = kind === "driver";
  // In a driver's card the form is one column.
  const wide = ride ? "" : "sm:col-span-2";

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
          <p className="font-bold">{ride ? "Sent. Kadao will ask the driver." : `Sent. Expect ${name} to message or call you.`}</p>
          <p className="mt-1 text-sm">{ride ? "We will call or text you with the answer and the price." : "Kadao will pass your details to them."} Keep your phone near you.</p>
        </div>
      </div>
    );
  }

  if (!open) {
    if (ride) return <Button type="button" className={className} onClick={() => setOpen(true)}><Send size={16} aria-hidden />Ask for a ride</Button>;
    return (
      <section className={`rounded-2xl border border-line bg-white p-4 ${className}`}>
        <h2 className="font-bold text-ink">Ask Kadao to contact them for you</h2>
        <Button type="button" className="mt-3" onClick={() => setOpen(true)}><Send size={16} aria-hidden />Send an inquiry</Button>
      </section>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className={`grid gap-3 rounded-2xl border border-line bg-white p-4 ${ride ? "" : "sm:grid-cols-2"} ${className}`}>
      <h2 className={`font-bold text-ink ${wide}`}>{ride ? `Ask for a ride with ${name}` : `Ask ${name} through Kadao`}</h2>
      <label className={label}>
        Your name
        <Input name="name" autoComplete="name" maxLength={80} required />
      </label>
      <label className={label}>
        Mobile number
        <Input name="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="09XX XXX XXXX" required />
      </label>
      <label className={label}>
        <span>{kind === "resort" ? "Check-in" : "Date"} {ride ? null : <span className="font-normal text-muted">(optional)</span>}</span>
        <DatePicker name="dateFrom" min={today} required={ride} />
      </label>
      {kind === "resort" ? (
        <label className={label}>
          Check-out <span className="font-normal text-muted">(optional)</span>
          <DatePicker name="dateTo" min={today} />
        </label>
      ) : (
        <label className={label}>
          <span>Time {ride ? null : <span className="font-normal text-muted">(optional)</span>}</span>
          <Input name="time" type="time" required={ride} />
        </label>
      )}
      <label className={label}>
        {ride ? "Passengers" : "Guests"}
        <Input name="guests" type="number" min={1} max={100} defaultValue={2} required />
      </label>
      <label className={`${label} ${wide}`}>
        <span>{ride ? "Where to?" : <>Message <span className="font-normal text-muted">(optional)</span></>}</span>
        <Textarea name="message" className="h-24 py-2" maxLength={600} required={ride} placeholder={ride ? "Pick-up place, where you want to go, and how long." : kind === "resort" ? "Room type, budget, questions." : "Occasion, food you want, questions."} />
      </label>
      <label className={`flex items-start gap-2 text-sm text-ink ${wide}`}>
        <Checkbox name="consent" value="on" required className="mt-0.5" />
        <span>Kadao may share these details with {ride ? "the driver" : name}.</span>
      </label>
      {/* Left empty by people; a bot that fills in every field is dropped. */}
      <label aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <BotCheck {...bot.widget} className={`${wide}`} />
      {error ? <p role="alert" className={`rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-danger ${wide}`}>{error}</p> : null}
      <div className={`flex flex-wrap items-center gap-3 ${wide}`}>
        <Button type="submit" disabled={pending}>{pending ? "Sending…" : ride ? "Send request" : "Send inquiry"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <p className={`text-xs ${wide}`}><a href="/privacy" target="_blank" className="text-muted underline">Privacy policy</a></p>
    </form>
  );
}
