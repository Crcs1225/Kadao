"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { Alert, btn, field, Section } from "@/components/ui/console-ui";
import { Loading } from "@/components/ui/loading";
import { useAction } from "@/features/admin/use-action";
import { manilaToday } from "@/lib/format";

type Room = FunctionReturnType<typeof api.resortCalendar.month>[number];

const DAY = 86_400_000;
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const nextMonth = (first: string, step: number) => {
  const d = new Date(`${first}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + step);
  return d.toISOString().slice(0, 10);
};
const monthLabel = (first: string) => new Date(`${first}T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Availability calendar: booked, closed and free units per room and night; close nights for maintenance. */
export function ResortCalendar() {
  const today = manilaToday();
  const [first, setFirst] = useState(monthStart(today));
  const until = nextMonth(first, 1);
  const rooms = useQuery(api.resortCalendar.month, { from: first, until });
  return (
    <>
      <Section title="Availability">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" className={btn.outline} aria-label="Previous month" disabled={first <= monthStart(today)} onClick={() => setFirst(nextMonth(first, -1))}><ChevronLeft size={16} aria-hidden /></button>
            <h2 className="min-w-40 text-center text-lg font-bold text-ink" aria-live="polite">{monthLabel(first)}</h2>
            <button type="button" className={btn.outline} aria-label="Next month" disabled={first >= nextMonth(monthStart(today), 11)} onClick={() => setFirst(nextMonth(first, 1))}><ChevronRight size={16} aria-hidden /></button>
          </div>
          <ul className="flex flex-wrap gap-3 text-xs text-muted">
            <li className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-success-soft ring-1 ring-success/40" />All free</li>
            <li className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-warning-soft ring-1 ring-warning/40" />Some booked</li>
            <li className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-danger/15 ring-1 ring-danger/40" />Full</li>
            <li className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-slate-200" />Closed by you</li>
            <li className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-primary" />Request waiting</li>
          </ul>
        </div>
        {rooms === undefined ? <Loading label="Loading calendar…" /> : rooms.length === 0 ? <p className="text-sm text-muted">Add rooms first in Rooms &amp; offers.</p> : (
          <div className="grid gap-6 xl:grid-cols-2">
            {rooms.map((room) => <RoomMonth key={room._id} room={room} first={first} today={today} />)}
          </div>
        )}
      </Section>
      {rooms && rooms.length ? <CloseNights rooms={rooms} today={today} /> : null}
    </>
  );
}

function RoomMonth({ room, first, today }: { room: Room; first: string; today: string }) {
  const lead = new Date(`${first}T00:00:00Z`).getUTCDay();
  return (
    <div>
      <p className="mb-2 font-bold text-ink">{room.name} <span className="text-sm font-normal text-muted">· {room.units} {room.units === 1 ? "unit" : "units"}</span></p>
      <div className="grid grid-cols-7 gap-1 text-center text-xs" role="grid" aria-label={`${room.name} availability`}>
        {WEEK.map((w) => <span key={w} className="py-1 font-semibold text-muted" role="columnheader">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`pad-${i}`} />)}
        {room.days.map((d) => {
          const past = d.date < today;
          const tone = past ? "bg-slate-50 text-muted" : d.closed >= room.units ? "bg-slate-200 text-ink" : d.available === 0 ? "bg-danger/15 text-danger" : d.booked + d.closed > 0 ? "bg-warning-soft text-ink" : "bg-success-soft text-ink";
          const label = `${d.date}: ${d.available} free, ${d.booked} booked${d.closed ? `, ${d.closed} closed` : ""}${d.requested ? `, ${d.requested} waiting` : ""}`;
          return (
            <span key={d.date} role="gridcell" title={label} aria-label={label} className={`relative flex min-h-12 flex-col items-center justify-center rounded-lg ${tone}`}>
              <span className="font-semibold">{Number(d.date.slice(8))}</span>
              {!past ? <span className="text-[10px] leading-none">{d.available}/{room.units}</span> : null}
              {d.requested && !past ? <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" /> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function CloseNights({ rooms, today }: { rooms: Room[]; today: string }) {
  const close = useMutation(api.resortCalendar.close);
  const reopen = useMutation(api.resortCalendar.reopen);
  const { error, pending, run } = useAction();
  const [roomId, setRoomId] = useState<Id<"rooms">>(rooms[0]!._id);
  const [from, setFrom] = useState(addDays(today, 1));
  const [last, setLast] = useState(addDays(today, 1));
  const [units, setUnits] = useState(1);
  const [note, setNote] = useState("");
  const room = rooms.find((r) => r._id === roomId) ?? rooms[0]!;
  const closures = rooms.flatMap((r) => r.closures.map((c) => ({ ...c, room: r.name })));
  return (
    <Section title="Close nights">
      <p className="mb-4 text-sm text-muted">Take units off sale for repairs or private use. Booked units cannot be closed; guests cannot book closed nights.</p>
      {error ? <Alert>{error}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block text-sm font-semibold text-ink">Room
          <select className={`${field} mt-1`} value={roomId} onChange={(e) => { setRoomId(e.target.value as Id<"rooms">); setUnits(1); }}>
            {rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-ink">First night<input type="date" className={`${field} mt-1`} min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > last) setLast(e.target.value); }} /></label>
        <label className="block text-sm font-semibold text-ink">Last night<input type="date" className={`${field} mt-1`} min={from} value={last} onChange={(e) => setLast(e.target.value)} /></label>
        <label className="block text-sm font-semibold text-ink">Units<input type="number" className={`${field} mt-1`} min={1} max={room.units} value={units} onChange={(e) => setUnits(Number(e.target.value))} /></label>
        <label className="block text-sm font-semibold text-ink">Note (only you see it)<input className={`${field} mt-1`} maxLength={120} value={note} placeholder="e.g. Repainting" onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <button type="button" className={`${btn.primary} mt-4`} disabled={pending || !from || !last || last < from}
        onClick={() => void run(async () => { await close({ roomId, from, until: addDays(last, 1), units, note }); setNote(""); })}>
        {pending ? "Saving…" : "Close these nights"}
      </button>
      {closures.length ? (
        <ul className="mt-5 divide-y divide-line rounded-card border border-line">
          {closures.map((c) => (
            <li key={c._id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <span><span className="font-semibold text-ink">{c.room}</span> · {c.units} {c.units === 1 ? "unit" : "units"} · {c.from} to {addDays(c.until, -1)}{c.note ? ` · ${c.note}` : ""}</span>
              <button type="button" className={btn.outline} disabled={pending} onClick={() => void run(() => reopen({ closureId: c._id }))}>Reopen</button>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}
