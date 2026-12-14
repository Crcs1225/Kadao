"use client"

import * as React from "react"
import { CalendarIcon } from "lucide-react"

import { cn } from "@/lib/cn"
import { Calendar } from "./calendar"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

/** "YYYY-MM-DD" at local noon, so no time zone moves it to another day. */
const toDate = (day: string) => new Date(`${day}T12:00:00`)
const toKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
const DAY = /^\d{4}-\d{2}-\d{2}$/

export function formatDay(day: string) {
  return toDate(day).toLocaleDateString("en-PH", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
}

type DatePickerProps = {
  /** "YYYY-MM-DD", or "" for none. */
  value?: string
  defaultValue?: string
  onChange?: (day: string) => void
  min?: string
  max?: string
  /** Posts the day with a form, like a native date input. */
  name?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
  id?: string
  className?: string
  /** Sizes and places the field (the button fills it). */
  wrapperClassName?: string
  /** Shows the field in the error colour, like aria-invalid on an input. */
  invalid?: boolean
  /** Month and year menus, for days far back such as a birthday. */
  yearPicker?: boolean
  "aria-label"?: string
  "aria-describedby"?: string
}

/**
 * Date field (shadcn/ui Popover + Calendar) that replaces <input type="date">: the same "YYYY-MM-DD" value, `min`,
 * `max`, `name` and `required`, but with Kadao's calendar on every phone and browser.
 */
function DatePicker({ value, defaultValue = "", onChange, min, max, name, required, disabled, placeholder = "Pick a date", id, className, wrapperClassName, invalid = false, yearPicker = false, ...aria }: DatePickerProps) {
  const [own, setOwn] = React.useState(defaultValue)
  const [open, setOpen] = React.useState(false)
  const day = value ?? own
  const valid = DAY.test(day)
  const [month, setMonth] = React.useState<Date | undefined>(undefined)
  const hidden = React.useRef<HTMLInputElement>(null)
  // A native date input stops its form when its day is outside min or max (say check-out before a later check-in).
  const outside = valid && ((min !== undefined && day < min) || (max !== undefined && day > max))
  React.useEffect(() => {
    hidden.current?.setCustomValidity(outside ? `Choose a day from ${min ? formatDay(min) : "the start"} to ${max ? formatDay(max) : "later"}.` : "")
  }, [outside, min, max])
  // form.reset() clears a native date input: do the same for the day kept here.
  React.useEffect(() => {
    const form = hidden.current?.form
    if (!form || value !== undefined) return
    const clear = () => setOwn(defaultValue)
    form.addEventListener("reset", clear)
    return () => form.removeEventListener("reset", clear)
  }, [value, defaultValue])
  // A birthday starts 25 years back, not on this month.
  const start = () => (valid ? toDate(day) : max && yearPicker ? new Date(toDate(max).getFullYear() - 25, 0, 1) : min ? toDate(min) : undefined)

  function pick(date: Date | undefined) {
    if (!date && required) return setOpen(false)
    const next = date ? toKey(date) : ""
    if (value === undefined) setOwn(next)
    onChange?.(next)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) setMonth(start()) }}>
      <div className={cn("relative w-full min-w-0", wrapperClassName)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            disabled={disabled}
            aria-label={aria["aria-label"]}
            aria-describedby={aria["aria-describedby"]}
            data-invalid={invalid || undefined}
            className={cn(
              "flex min-h-11 w-full min-w-0 items-center gap-2 rounded-input border border-line bg-white px-3 py-1 text-left text-sm transition-[color,box-shadow] outline-none md:min-h-10",
              "focus-visible:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50",
              !valid && "text-muted-foreground",
              invalid && "border-destructive ring-destructive/20",
              className
            )}
          >
            <CalendarIcon className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{valid ? formatDay(day) : placeholder}</span>
          </button>
        </PopoverTrigger>
        {name || required || min || max ? (
          // Posts the value (with `name`) and lets the browser's own "required" check stop an empty form.
          <input
            ref={hidden}
            tabIndex={-1}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
            name={name}
            required={required}
            disabled={disabled}
            value={day}
            onChange={() => undefined}
          />
        ) : null}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={valid ? toDate(day) : undefined}
          onSelect={pick}
          month={month}
          onMonthChange={setMonth}
          startMonth={min ? toDate(min) : yearPicker ? new Date(1920, 0, 1) : undefined}
          endMonth={max ? toDate(max) : yearPicker ? new Date(new Date().getFullYear() + 10, 11, 31) : undefined}
          captionLayout={yearPicker ? "dropdown" : "label"}
          disabled={(date) => (min !== undefined && toKey(date) < min) || (max !== undefined && toKey(date) > max)}
          autoFocus
        />
        {!required && valid ? (
          <div className="border-t border-line p-2">
            <button type="button" className="w-full rounded-input px-3 py-2 text-sm font-semibold text-muted hover:bg-cream" onClick={() => pick(undefined)}>Clear date</button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

export { DatePicker }
