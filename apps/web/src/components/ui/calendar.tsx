"use client"

import * as React from "react"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { DayPicker, getDefaultClassNames, type DayButton } from "react-day-picker"

import { cn } from "@/lib/cn"
import { buttonVariants } from "./button"

/** shadcn/ui Calendar (react-day-picker) in Kadao's look. Day cells are 40 px, large enough to tap. */
function Calendar({ className, classNames, showOutsideDays = true, components, ...props }: React.ComponentProps<typeof DayPicker>) {
  const defaults = getDefaultClassNames()
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("bg-white p-2 [--cell-size:--spacing(10)]", className)}
      classNames={{
        root: cn("w-fit", defaults.root),
        months: cn("relative flex flex-col gap-4 md:flex-row", defaults.months),
        month: cn("flex w-full flex-col gap-3", defaults.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1", defaults.nav),
        button_previous: cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "size-(--cell-size) p-0 aria-disabled:opacity-40", defaults.button_previous),
        button_next: cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "size-(--cell-size) p-0 aria-disabled:opacity-40", defaults.button_next),
        month_caption: cn("flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)", defaults.month_caption),
        caption_label: cn("text-sm font-bold text-ink select-none", props.captionLayout?.startsWith("dropdown") && "flex h-8 items-center gap-1 rounded-input pr-1 pl-2 [&>svg]:size-3.5 [&>svg]:text-muted", defaults.caption_label),
        dropdowns: cn("flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-semibold", defaults.dropdowns),
        dropdown_root: cn("relative rounded-input border border-line has-focus:border-primary/40 has-focus:ring-[3px] has-focus:ring-primary/20", defaults.dropdown_root),
        dropdown: cn("absolute inset-0 opacity-0", defaults.dropdown),
        month_grid: "w-full border-collapse",
        weekdays: cn("flex", defaults.weekdays),
        weekday: cn("flex-1 text-[0.75rem] font-semibold text-muted select-none", defaults.weekday),
        week: cn("mt-1 flex w-full", defaults.week),
        day: cn("relative aspect-square size-(--cell-size) p-0 text-center select-none", defaults.day),
        today: cn("[&>button]:font-extrabold [&>button]:text-primary", defaults.today),
        outside: cn("text-faint", defaults.outside),
        disabled: cn("text-faint opacity-50", defaults.disabled),
        hidden: cn("invisible", defaults.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: chevron, ...rest }) =>
          orientation === "left" ? <ChevronLeftIcon className={cn("size-4", chevron)} {...rest} />
            : orientation === "down" ? <ChevronDownIcon className={cn("size-4", chevron)} {...rest} />
            : <ChevronRightIcon className={cn("size-4", chevron)} {...rest} />,
        DayButton: CalendarDayButton,
        ...components,
      }}
      {...props}
    />
  )
}

function CalendarDayButton({ className, day, modifiers, ...props }: React.ComponentProps<typeof DayButton>) {
  const ref = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => { if (modifiers.focused) ref.current?.focus() }, [modifiers.focused])
  return (
    <button
      ref={ref}
      type="button"
      data-day={day.date.toDateString()}
      data-selected-single={modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle}
      className={cn(
        "flex size-(--cell-size) items-center justify-center rounded-full text-sm font-medium text-ink outline-none hover:bg-primary-soft focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:pointer-events-none",
        "data-[selected-single=true]:bg-primary data-[selected-single=true]:font-bold data-[selected-single=true]:text-white",
        className
      )}
      {...props}
    />
  )
}

export { Calendar, CalendarDayButton }
