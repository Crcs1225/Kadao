"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, BadgeCheck, BedDouble, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { TENANT } from "@/features/site/site-parts";
import { errorText } from "@/lib/errors";
import { manilaDate, manilaToday, pesoExact } from "@/lib/format";

import { button, card, ErrorNote, input, PageTitle } from "./tourist-ui";

const PLACE = { resort: "Resort", hotel: "Hotel", transient: "Transient" } as const;
const STAY_STATUS: Record<string, { label: string; className: string }> = {
  requested: { label: "Waiting for the place", className: "bg-primary-soft text-primary" },
  confirmed: { label: "Confirmed", className: "bg-success-soft text-success" },
  declined: { label: "Declined", className: "bg-cream text-muted" },
  inquiry: { label: "Inquiry", className: "bg-cream text-muted" },
};

/** Tourist area: your stays (pay the deposit once confirmed), then places you can request. */
export function StaysPage() {
  const stays = useQuery(api.resorts.mine, {});
  const places = useQuery(api.catalog.resorts, { tenantSlug: TENANT, onDate: manilaToday() });
  const rooms = stays?.filter((s) => s.roomName !== null) ?? [];
  return (
    <div className="min-w-0">
      <PageTitle title="Stays">Resorts, hotels and transients. Request your dates; once the place confirms, pay a deposit and Kadao&apos;s fee online and the rest at check-in.</PageTitle>
      {rooms.length > 0 ? (
        <section className={`${card} mb-6`} aria-labelledby="my-stays">
          <h2 id="my-stays" className="mb-3 text-xl font-extrabold text-ink">Your stays</h2>
          <ul className="divide-y divide-line">
            {rooms.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  <span className="block font-bold text-ink">{s.resortName} · {s.roomName}</span>
                  <span className="text-sm text-muted">{s.checkIn} to {s.checkOut}{s.stayQuote ? ` · deposit ${pesoExact(s.stayQuote.deposit)}, at check-in ${pesoExact(s.stayQuote.dueAtCheckIn)}` : ""}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STAY_STATUS[s.status]?.className ?? ""}`}>{STAY_STATUS[s.status]?.label ?? s.status}</span>
                  {s.depositPaid ? <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success">Deposit paid</span> : null}
                  {s.depositDue ? <Link href={`/dashboard/checkout/stay/${s._id}`} className={button.primary}>Pay deposit</Link> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {places === undefined ? <p className="text-muted">Loading places…</p> : (
        <ul className="grid gap-6 md:grid-cols-2">
          {places.map((p) => (
            <li key={p._id}>
              <Link href={`/dashboard/stays/${p._id}`} className={`${card} flex h-full gap-4 transition-shadow hover:shadow-lg`}>
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-pink/50"><BedDouble className="text-primary" aria-hidden /></span>
                <span className="min-w-0">
                  <span className="block text-lg font-bold text-ink">{p.name}</span>
                  <span className="mt-1 block text-sm text-muted">{p.description}</span>
                  <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary">
                    {p.canBookOnline ? <><BadgeCheck size={14} aria-hidden /> Request online</> : <><MessageCircle size={14} aria-hidden /> Inquiry only</>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Pick a room and dates; the place confirms before any payment. */
export function StayRequestPage() {
  const { resortId } = useParams<{ resortId: Id<"resorts"> }>();
  const router = useRouter();
  const today = manilaToday();
  const place = useQuery(api.resorts.get, { resortId, onDate: today });
  const request = useMutation(api.resorts.request);
  const [roomId, setRoomId] = useState<string>("");
  const [checkIn, setCheckIn] = useState(() => manilaDate(Date.now() + 7 * 24 * 3600 * 1000));
  const [checkOut, setCheckOut] = useState(() => manilaDate(Date.now() + 9 * 24 * 3600 * 1000));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  if (place === undefined) return <p className="text-muted">Loading…</p>;
  if (place === null) return <p className={card}>This place is not available.</p>;
  const room = place.rooms.find((r) => r._id === roomId);
  const nights = Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
  const stayTotal = room && nights > 0 ? room.nightlyRate * nights : null;

  async function send() {
    if (inFlight.current || !room) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      await request({ resortId, roomId: room._id, checkIn, checkOut });
      router.push("/dashboard/stays");
    } catch (e) {
      setError(errorText(e));
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/stays" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-primary"><ArrowLeft size={16} aria-hidden /> Stays</Link>
      <PageTitle title={place.name}>{PLACE[place.kind ?? "resort"]} · {place.description}</PageTitle>
      {!place.canBookOnline ? (
        <p className={`${card} text-muted`}>This place takes inquiries only for now (its permit is not verified on Kadao yet). Contact it from the Kadao app.</p>
      ) : (
        <section className={`${card} space-y-4`}>
          <fieldset disabled={saving} className="space-y-4">
            <legend className="text-lg font-extrabold text-ink">Request your dates</legend>
            <div className="grid gap-2">
              {place.rooms.map((r) => (
                <label key={r._id} className={`flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 ${roomId === r._id ? "border-primary bg-primary-soft" : "border-line bg-white"}`}>
                  <span className="flex items-center gap-3"><input type="radio" name="room" value={r._id} checked={roomId === r._id} onChange={() => setRoomId(r._id)} className="accent-primary" /><span className="font-semibold text-ink">{r.name}</span><span className="text-xs text-muted">up to {r.capacity}</span></span>
                  <span className="font-bold tabular-nums">{pesoExact(r.nightlyRate)}/night</span>
                </label>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-bold text-ink">Check-in<input type="date" min={today} className={input} value={checkIn} onChange={(e) => setCheckIn(e.target.value)} /></label>
              <label className="grid gap-1 text-sm font-bold text-ink">Check-out<input type="date" min={checkIn} className={input} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></label>
            </div>
          </fieldset>
          {stayTotal !== null ? (
            <p className="rounded-2xl bg-cream p-4 text-sm text-ink">
              {nights} {nights === 1 ? "night" : "nights"} · {pesoExact(stayTotal)} total. After the place confirms, you pay a deposit and Kadao&apos;s booking fee online; the rest at check-in.
            </p>
          ) : null}
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <button type="button" className={`${button.primary} w-full`} disabled={!room || nights < 1 || saving} onClick={() => void send()}>{saving ? "Sending…" : "Send request"}</button>
          <p className="text-xs text-muted">Nothing is charged until the place confirms.</p>
        </section>
      )}
    </div>
  );
}
