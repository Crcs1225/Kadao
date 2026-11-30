"use client";

import { useId, useState } from "react";

import { manilaAt, manilaDate, manilaToday } from "@/lib/format";

import { ErrorNote, input } from "./tourist-ui";

function scheduledPickup(date: string, time: string, today: string, tomorrow: string, now = Date.now()) {
  if ((date !== today && date !== tomorrow) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const instant = Date.parse(`${date}T${time}:00+08:00`);
  return Number.isFinite(instant) && instant > now ? instant : null;
}

export function usePickupSchedule() {
  const [when, setWhen] = useState("now");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const today = manilaToday();
  const tomorrow = manilaDate(manilaAt(1, 0));
  const pickupAt = when === "now" ? null : scheduledPickup(date, time, today, tomorrow);
  const validTime = when === "now" || pickupAt !== null;
  const onDate = when === "now" ? today : date;
  return { when, setWhen, date, setDate, time, setTime, today, tomorrow, pickupAt, validTime, onDate };
}

export function PickupSchedule({ schedule, onChange }: { schedule: ReturnType<typeof usePickupSchedule>; onChange: () => void }) {
  const { when, setWhen, date, setDate, time, setTime, today, tomorrow, validTime } = schedule;
  const helpId = useId();
  return (
    <div className="space-y-3">
      <label className="grid gap-2 text-sm font-bold text-ink sm:max-w-64">
        Pickup time
        <select className={input} value={when} onChange={(event) => { setWhen(event.target.value); onChange(); }}>
          <option value="now">Now</option>
          <option value="scheduled">Schedule pickup</option>
        </select>
      </label>
      {when === "scheduled" && (
        <div className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
              Pickup date
              <input type="date" className={input} value={date} min={today} max={tomorrow} required
                aria-describedby={helpId} onChange={(event) => { setDate(event.target.value); onChange(); }} />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
              Pickup time
              <input type="time" className={input} value={time} required
                aria-describedby={helpId} onChange={(event) => { setTime(event.target.value); onChange(); }} />
            </label>
          </div>
          <p id={helpId} className="text-sm text-muted">Choose a future time today or tomorrow in Manila time.</p>
          {date && time && !validTime && <ErrorNote>Enter a valid pickup date and time within the booking window.</ErrorNote>}
        </div>
      )}
    </div>
  );
}
