"use client";

import { useId, useState } from "react";

import { manilaAt, manilaDate, manilaToday } from "@/lib/format";

import { ErrorNote } from "./tourist-ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";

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
        <Select value={when} onValueChange={(v) => { setWhen(v); onChange(); }}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="now">Now</SelectItem>
          <SelectItem value="scheduled">Schedule pickup</SelectItem>
        </SelectContent></Select>
      </label>
      {when === "scheduled" && (
        <div className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
              Pickup date
              <DatePicker className="min-h-11 rounded-2xl px-4" value={date} min={today} max={tomorrow} required aria-describedby={helpId} onChange={(day) => { setDate(day); onChange(); }} />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">
              Pickup time
              <Input type="time" className="min-h-11 rounded-2xl px-4" value={time} required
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
