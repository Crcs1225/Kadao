"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import { useState } from "react";
import { DayPicker } from "react-day-picker";

import "react-day-picker/style.css";
import "./stay-calendar.css";

import { Input } from "@/components/ui/input";
import { Choice, Choices } from "@/components/ui/choices";

export type StayDates = { checkIn: string; checkOut: string };

const toDate = (day: string) => new Date(`${day}T12:00:00`);

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function advance(day: string, count: number) {
  const date = toDate(day);
  date.setDate(date.getDate() + count);
  return dateKey(date);
}

export function StayDatePicker({ resortId, roomId, dates, today, disabled, onChange }: {
  resortId: Id<"resorts">;
  roomId: Id<"rooms">;
  dates: StayDates;
  today: string;
  disabled: boolean;
  onChange: (dates: StayDates) => void;
}) {
  const [mode, setMode] = useState<"calendar" | "manual">("calendar");
  const [active, setActive] = useState<keyof StayDates>("checkIn");
  const [month, setMonth] = useState(() => toDate(today));
  const { checkIn, checkOut } = dates;
  const validStart = Boolean(checkIn && checkIn >= today);
  const earliestEnd = validStart ? advance(checkIn, 1) : today;
  const latestEnd = validStart ? advance(checkIn, 30) : undefined;
  const field = active === "checkOut" && validStart ? "checkOut" : "checkIn";
  const availability = useQuery(api.resorts.availability, mode === "calendar" ? {
    resortId, roomId,
    checkIn: dateKey(new Date(month.getFullYear(), month.getMonth(), 1)),
    checkOut: dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 1)),
  } : "skip");
  const full = new Set(availability?.filter((day) => day.available === 0).map((day) => day.date));

  function setStart(day: string, fromCalendar: boolean) {
    const keepEnd = Boolean(day && checkOut > day && checkOut <= advance(day, 30));
    onChange({ checkIn: day, checkOut: keepEnd ? checkOut : "" });
    if (day && fromCalendar && !keepEnd) {
      setActive("checkOut");
      setMonth(toDate(advance(day, 1)));
    }
  }

  function edit(target: keyof StayDates) {
    setActive(target);
    setMonth(toDate(dates[target] || (target === "checkOut" ? earliestEnd : today)));
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <legend className="sr-only">Select stay dates</legend>
      <Choices value={String(mode)} aria-label="Date entry mode" className="flex w-fit max-w-full flex-wrap rounded-full bg-primary-soft p-1">
        {(["calendar", "manual"] as const).map((option) => (
          <Choice plain key={option} value={String(option)}
            className="min-h-10 rounded-full px-4 text-sm font-bold text-ink data-[state=on]:bg-white data-[state=on]:shadow-sm"
            onClick={() => { setMode(option); if (option === "calendar") edit(checkIn && !checkOut ? "checkOut" : "checkIn"); }}>
            {option === "calendar" ? "Calendar" : "Enter dates"}
          </Choice>
        ))}
      </Choices>
      {mode === "calendar" ? (
        <>
          <Choices value={String(field)} aria-label="Date to edit" className="grid grid-cols-2 gap-2">
            {(["checkIn", "checkOut"] as const).map((target) => (
              <Choice plain key={target} value={String(target)} disabled={target === "checkOut" && !validStart}
                className="min-w-0 rounded-2xl border border-line bg-white px-3 py-2 text-left text-ink data-[state=on]:border-primary data-[state=on]:bg-primary-soft disabled:opacity-50"
                onClick={() => edit(target)}>
                <span className="block text-sm font-extrabold">{target === "checkIn" ? "Check-in" : "Checkout"}</span>
                <span className="block break-words text-xs text-muted">{dates[target] || "Select date"}</span>
              </Choice>
            ))}
          </Choices>
          <p className="text-sm text-muted">
            {field === "checkIn" ? "Choose the first night of your stay." : "Choose the day you’ll leave."} Crossed-out nights are full.
          </p>
          <DayPicker mode="single" selected={dates[field] ? toDate(dates[field]) : undefined} onSelect={(_, day) => {
            const key = dateKey(day);
            if (disabled) return;
            if (field === "checkIn") setStart(key, true);
            else onChange({ checkIn, checkOut: key });
          }} month={month} onMonthChange={setMonth}
            today={toDate(today)} startMonth={toDate(today)}
            disabled={disabled ? true : (day) => {
              const key = dateKey(day);
              return field === "checkIn" ? key < today || full.has(key) :
                key < earliestEnd || (latestEnd !== undefined && key > latestEnd);
            }}
            modifiers={{
              full: (day) => dateKey(day) >= today && full.has(dateKey(day)),
              stay: (day) => Boolean(checkIn && checkOut && dateKey(day) >= checkIn && dateKey(day) <= checkOut),
            }}
            modifiersClassNames={{ full: "line-through text-danger", stay: "stay-calendar-selected-span" }}
            className="stay-availability-calendar" />
        </>
      ) : (
        <div className="grid gap-3 min-[400px]:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">Check-in
            <Input type="date" className="min-h-11 rounded-2xl px-4" min={today} value={checkIn} onChange={(event) => setStart(event.target.value, false)} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-bold text-ink">Checkout
            <Input type="date" className="min-h-11 rounded-2xl px-4" min={earliestEnd} max={latestEnd} value={checkOut} disabled={!validStart}
              onChange={(event) => onChange({ checkIn, checkOut: event.target.value })} />
          </label>
        </div>
      )}
    </fieldset>
  );
}
