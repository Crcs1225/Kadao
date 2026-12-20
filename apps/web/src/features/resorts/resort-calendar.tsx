"use client";


import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Alert, btn, Section } from "@/components/ui/console-ui";
import { Loading } from "@/components/ui/loading";
import { useAction } from "@/features/admin/use-action";
import { manilaToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Modal, type ModalHandle } from "@/components/ui/modal";
import { DataTable, dataColumns, ownerTable, ownerTableHead } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";

type Room = FunctionReturnType<typeof api.resortCalendar.month>[number];
const closureCol = dataColumns<Room["closures"][number] & { room: string }>();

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
      <Section variant="admin" title="Availability" action={<div className="flex flex-wrap gap-2"><Link href="/resort/rooms#add-room" className={btn.outline}>Add room</Link><Link href="/resort/bookings#manual-request" className={btn.primary}>Add booking request</Link><Link href="/resort/bookings" className={btn.outline}>Manage bookings</Link></div>}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto sm:gap-2">
            <Button type="button" variant="outline" aria-label="Previous month" disabled={first <= monthStart(today)} onClick={() => setFirst(nextMonth(first, -1))}><ChevronLeft size={16} aria-hidden /></Button>
            <h2 className="min-w-0 flex-1 text-center text-base font-bold text-ink sm:min-w-40 sm:text-lg" aria-live="polite">{monthLabel(first)}</h2>
            <Button type="button" variant="outline" aria-label="Next month" disabled={first >= nextMonth(monthStart(today), 11)} onClick={() => setFirst(nextMonth(first, 1))}><ChevronRight size={16} aria-hidden /></Button>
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
  const dialog = useRef<ModalHandle>(null);
  const titleId = useId();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const selected = room.days.find((day) => day.date === selectedDate);
  const closures = selectedDate ? room.closures.filter((closure) => closure.from <= selectedDate && selectedDate < closure.until) : [];
  return (
    <div className="rounded-2xl border border-line bg-white p-4 sm:p-5">
      <p className="mb-2 font-bold text-ink">{room.name} <span className="text-sm font-normal text-muted">· {room.units} {room.units === 1 ? "unit" : "units"}</span></p>
      <div className="grid grid-cols-7 gap-1 text-center text-xs" role="group" aria-label={`${room.name} availability`}>
        {WEEK.map((w) => <span key={w} className="py-1 font-semibold text-muted" role="columnheader">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`pad-${i}`} />)}
        {room.days.map((d) => {
          const past = d.date < today;
          const tone = past ? "bg-slate-50 text-muted" : d.closed >= room.units ? "bg-slate-200 text-ink" : d.available === 0 ? "bg-danger/15 text-danger" : d.booked + d.closed > 0 ? "bg-warning-soft text-ink" : "bg-success-soft text-ink";
          const label = `${d.date}: ${d.available} free, ${d.booked} booked${d.closed ? `, ${d.closed} closed` : ""}${d.requested ? `, ${d.requested} waiting` : ""}`;
          return (
            <span key={d.date} className="min-w-0">
              <button type="button" title={label} aria-label={`${room.name}, ${label}. View details`} onClick={() => { setSelectedDate(d.date); dialog.current?.showModal(); }} className={`relative flex min-h-12 w-full flex-col items-center justify-center rounded-lg transition hover:ring-2 hover:ring-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${tone}`}>
                <span className="font-semibold">{Number(d.date.slice(8))}</span>
                {!past ? <span className="text-[10px] leading-none">{d.available}/{room.units}</span> : null}
                {d.requested && !past ? <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" /> : null}
              </button>
            </span>
          );
        })}
      </div>
      <Modal title="" ref={dialog} labelledBy={titleId} closeOnOutside className="max-w-lg">
        {selected && <>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0"><p className="text-sm font-semibold text-primary">{room.name}</p><h2 id={titleId} className="mt-1 text-xl font-bold">{new Date(`${selected.date}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}</h2></div>
            <Button type="button" aria-label="Close day details" onClick={() => dialog.current?.close()} variant="ghost" size="icon" className="shrink-0 text-muted"><X size={20} aria-hidden /></Button>
          </div>
          <p className="mt-4 text-sm text-muted">Availability for this room on the selected night.</p>
          <dl className="mt-5 grid grid-cols-2 gap-3">
            {[["Total rooms", room.units], ["Available", selected.available], ["Booked", selected.booked], ["Closed", selected.closed], ["Requests waiting", selected.requested]].map(([label, value]) => <div key={label} className="rounded-2xl bg-slate-50 p-4"><dt className="text-xs font-semibold text-muted">{label}</dt><dd className="mt-1 text-xl font-bold tabular-nums text-ink">{value}</dd></div>)}
          </dl>
          {closures.length > 0 && <div className="mt-5"><h3 className="text-sm font-bold">Closure details</h3><ul className="mt-2 space-y-2">{closures.map((closure) => <li key={closure._id} className="rounded-xl bg-cream p-3 text-sm"><span className="font-semibold">{closure.units} {closure.units === 1 ? "room" : "rooms"} closed</span>{closure.note && <p className="mt-1 break-words text-muted">{closure.note}</p>}</li>)}</ul></div>}
          <div className="mt-6 flex justify-end"><Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Close</Button></div>
        </>}
      </Modal>
    </div>
  );
}

function CloseNights({ rooms, today }: { rooms: Room[]; today: string }) {
  const dialog = useRef<ModalHandle>(null);
  const close = useMutation(api.resortCalendar.close);
  const reopen = useMutation(api.resortCalendar.reopen);
  const { error, pending, run } = useAction();
  const [roomId, setRoomId] = useState<Id<"rooms">>(rooms[0]!._id);
  const [from, setFrom] = useState(addDays(today, 1));
  const [last, setLast] = useState(addDays(today, 1));
  const [units, setUnits] = useState(1);
  const [note, setNote] = useState("");
  const room = rooms.find((r) => r._id === roomId) ?? rooms[0]!;
  const closures = useMemo(() => rooms.flatMap((r) => r.closures.map((c) => ({ ...c, room: r.name }))), [rooms]);
  const closureColumns = useMemo(() => closureCol.columns([
    closureCol.accessor("room", { header: "Room", meta: { className: "font-bold" } }),
    closureCol.accessor("from", { header: "Dates", meta: { className: "whitespace-nowrap" }, cell: ({ row: { original: c } }) => `${c.from} to ${addDays(c.until, -1)}` }),
    closureCol.accessor("units", { header: "Units" }),
    closureCol.accessor("note", { header: "Note", enableSorting: false, meta: { className: "text-muted" }, cell: ({ getValue }) => getValue() || "-" }),
    closureCol.display({ id: "action", header: "Action", cell: ({ row: { original: c } }) => <Button type="button" variant="outline" disabled={pending} onClick={() => void run(() => reopen({ closureId: c._id }))}>Reopen</Button> }),
  ]), [pending, run, reopen]);
  return (
    <Section variant="admin" title="Closed nights" action={<Button type="button" onClick={() => dialog.current?.showModal()}>Close nights</Button>}>
      <p className="mb-4 text-sm text-muted">Manage room units closed for repairs or private use.</p>
      {error ? <Alert>{error}</Alert> : null}
      <Modal title="" ref={dialog} labelledBy="close-nights-title" className="max-w-2xl">
        <div className="mb-5 flex items-center justify-between gap-4"><h2 id="close-nights-title" className="text-xl font-bold">Close nights</h2><Button type="button" aria-label="Close" disabled={pending} variant="ghost" size="icon" onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></Button></div>
        <p className="mb-4 text-sm text-muted">Booked units cannot be closed. Guests cannot book closed nights.</p>
        {error ? <Alert>{error}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-ink">Room
          <Select value={roomId} onValueChange={(v) => { setRoomId(v as Id<"rooms">); setUnits(1); }}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>
            {rooms.map((r) => <SelectItem key={r._id} value={r._id}>{r.name}</SelectItem>)}
          </SelectContent></Select>
        </label>
        <label className="block text-sm font-semibold text-ink">First night<DatePicker className="mt-1" min={today} value={from} onChange={(day) => { setFrom(day); if (day > last) setLast(day); }} /></label>
        <label className="block text-sm font-semibold text-ink">Last night<DatePicker className="mt-1" min={from} value={last} onChange={(day) => setLast(day)} /></label>
        <label className="block text-sm font-semibold text-ink">Units<Input type="number" className="mt-1" min={1} max={room.units} value={units} onChange={(e) => setUnits(Number(e.target.value))} /></label>
      </div>
      <label className="mt-4 block text-sm font-semibold text-ink">Note (only you see it)
        <Textarea className="mt-1 min-h-24 resize-y py-2" maxLength={120} value={note} placeholder="e.g. Repainting" onChange={(e) => setNote(e.target.value)} />
      </label>
      <Button type="button" className="mt-4" disabled={pending || !from || !last || last < from}
        onClick={() => void run(async () => { await close({ roomId, from, until: addDays(last, 1), units, note }); setNote(""); dialog.current?.close(); })}>
        {pending ? "Saving…" : "Close these nights"}
      </Button>
      </Modal>
      {closures.length ? <DataTable label="Closed nights" data={closures} columns={closureColumns} getRowId={(c) => c._id} empty="No closed nights."
        className={cn(ownerTable, "min-w-[650px]")} headClassName={ownerTableHead} bodyClassName="divide-y divide-line" /> : <p className="text-sm text-muted">No closed nights.</p>}
    </Section>
  );
}
