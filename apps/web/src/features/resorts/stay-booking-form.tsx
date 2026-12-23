"use client";

import { dayRange } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { button, card, ErrorNote } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { useKeyedMutation } from "@kadao/ui/use-keyed-mutation";
import { manilaToday, pesoExact } from "@/lib/format";

import { StayDatePicker, type StayDates } from "./stay-date-picker";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Room = { _id: Id<"rooms">; name: string; capacity: number };
export function StayBookingForm({ resortId, room, selection, onDatesChange, promotion, onClearPromotion }: {
  resortId: Id<"resorts">; room: Room; selection: StayDates; onDatesChange: (dates: StayDates) => void;
  promotion?: { id: string; name: string }; onClearPromotion: (id: string) => void;
}) {
  const profile = useQuery(api.me.profile, {});
  const today = manilaToday();
  const [guests, setGuests] = useState("1");
  const [phone, setPhone] = useState("");
  const [facebook, setFacebook] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const promoId = promotion?.id ?? null;
  const request = useKeyedMutation(api.resorts.request);
  const { checkIn, checkOut } = selection;
  const dates = checkIn >= today && checkOut > checkIn ? selection : null;
  const nights = dates ? (Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000 : 0;
  const quote = useQuery(api.resorts.quoteStay, dates ? { resortId, roomId: room._id, ...dates, promoId } : "skip");

  async function submit() {
    if (!dates || !quote?.available || quote.promotionUnavailable || busy || sent) return;
    setBusy(true);
    setFeedback("");
    try {
      await request({ resortId, roomId: room._id, ...dates, promoId, guests: Number(guests), expectedTotal: quote.total, ...(phone.trim() ? { contactPhone: phone.trim() } : {}), ...(facebook.trim() ? { contactFacebook: facebook.trim() } : {}) });
      if (promoId) onClearPromotion(promoId);
      setSent(true);
    } catch (failure) {
      setFeedback(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${card} min-w-0 space-y-4 p-4 sm:p-6`} aria-labelledby="stay-dates">
      <h2 id="stay-dates" className="text-xl font-extrabold">Dates for {room.name}</h2>
      <StayDatePicker resortId={resortId} roomId={room._id} dates={selection} today={today} disabled={busy}
        onChange={(value) => { onDatesChange(value); setSent(false); setFeedback(""); }} />
      {checkIn && checkIn < today ? <ErrorNote>Check-in must be today or later.</ErrorNote> :
        checkIn && !dates && <p role="status" className="rounded-xl bg-primary-soft p-3 text-sm text-ink">
          Choose a checkout date after your check-in date.
        </p>}
      <label className="block text-sm font-bold">Guests (max {room.capacity})
        <Input className={`min-h-11 rounded-2xl px-4 mt-1`} type="number" min="1" max={room.capacity} value={guests}
          onChange={(event) => setGuests(event.target.value)} disabled={busy || sent} />
      </label>
      <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
        <p className="text-sm font-bold">Contact for this booking</p>
        <p className="text-xs text-muted">The property can use these details to contact you about your stay. If left blank, your account phone is used when available.</p>
        <label className="block text-sm font-bold">Phone number (optional)<Input type="tel" maxLength={40} className={`min-h-11 rounded-2xl px-4 mt-1`} value={phone} onChange={(event) => setPhone(event.target.value)} disabled={busy || sent} /></label>
        <label className="block text-sm font-bold">Facebook or Messenger link (optional)<Input type="url" maxLength={500} placeholder="https://facebook.com/..." className={`min-h-11 rounded-2xl px-4 mt-1`} value={facebook} onChange={(event) => setFacebook(event.target.value)} disabled={busy || sent} /></label>
      </div>
      {dates && <p className="text-sm font-semibold">{dayRange(dates.checkIn, dates.checkOut)}</p>}
      {dates && quote === undefined && <p role="status" className="text-sm text-muted">Checking availability...</p>}
      {dates && quote === null && <ErrorNote>Choose between 1 and 30 nights.</ErrorNote>}
      {promotion && !sent && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm">
          <span><span className="text-muted">Promotion</span> <strong>{promotion.name}</strong></span>
          <Button type="button" variant="link" className="h-auto min-h-0 px-0 py-0 underline min-h-11 text-primary" disabled={busy} onClick={() => {
 onClearPromotion(promotion.id);
 setFeedback("");
 }}>Remove</Button>
        </div>
      )}
      {quote?.promotionUnavailable && <ErrorNote>This promotion is unavailable. Choose another promotion or continue without one.</ErrorNote>}
      {quote && (quote.available ? (
        <section aria-label="Stay quote" className="rounded-2xl border border-accent/60 bg-white px-4 py-3 text-ink">
          <h3 className="flex items-center gap-2 border-b border-line pb-3 font-extrabold">
            <ReceiptText size={18} className="text-primary" aria-hidden /> Stay quote
          </h3>
          <dl className="space-y-2 pt-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="min-w-0 text-muted">{nights} {nights === 1 ? "night" : "nights"} at {pesoExact(quote.nightlyRate)}</dt>
              <dd className="shrink-0 font-semibold tabular-nums">{pesoExact(quote.total + quote.discount)}</dd>
            </div>
            {quote.discount > 0 && <div className="flex justify-between gap-3 text-success">
              <dt className="min-w-0 break-words">{quote.promoName ?? "Promotion"}</dt>
              <dd className="shrink-0 font-bold tabular-nums">-{pesoExact(quote.discount)}</dd>
            </div>}
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-dashed border-accent pt-3">
              <dt className="font-extrabold">Stay total</dt>
              <dd className="text-xl font-extrabold tabular-nums">{pesoExact(quote.total)}</dd>
            </div>
          </dl>
        </section>
      ) : <ErrorNote>One or more nights are full. Choose different dates or another room.</ErrorNote>)}
      {feedback && <ErrorNote>{feedback}</ErrorNote>}
      {sent ? <p role="status" className="text-sm font-semibold">Request sent. <Link href="/dashboard/stays/requests" className="underline">Track it in My stays</Link>.</p> :
        profile === undefined ? null : !profile ? <Link href={`/sign-in?returnTo=${encodeURIComponent(`/resorts/${resortId}`)}`} className={button.primary}>Sign in to request a stay</Link> :
          profile.activeRole !== "tourist" ? <p className="text-sm text-muted">Use a tourist account to request a stay.</p> :
          <Button type="button" size="lg" className="w-full" disabled={!quote?.available || quote.promotionUnavailable || busy ||
            !Number.isInteger(Number(guests)) || Number(guests) < 1 || Number(guests) > room.capacity}
            onClick={() => void submit()}>{busy ? "Sending..." : "Request this room"}</Button>}
      <p className="text-xs text-muted">Nothing to pay yet. When the property confirms, you pay the deposit and Kadao&apos;s fee online, and the rest at check-in.</p>
    </section>
  );
}
