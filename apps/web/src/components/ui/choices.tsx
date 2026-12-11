"use client";

import * as React from "react";

import { cn } from "@/lib/cn";

import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

/**
 * Pick one of a few (filters, a period): shadcn/ui ToggleGroup in Kadao's chip look. Arrow keys move between the
 * choices. Each choice keeps its own onClick; `value` only marks the chosen one.
 */
function Choices({ className, value, ...props }: Omit<React.ComponentProps<typeof ToggleGroup>, "type" | "value" | "defaultValue" | "onValueChange"> & { value: string }) {
  return <ToggleGroup type="single" value={value} spacing={2} className={cn("w-auto flex-wrap", className)} {...props} />;
}

/** One choice. Without `plain` it is a Kadao chip: light blue, solid blue when chosen. */
function Choice({ className, plain = false, ...props }: React.ComponentProps<typeof ToggleGroupItem> & { plain?: boolean }) {
  return (
    <ToggleGroupItem
      className={cn(
        "h-auto",
        !plain && "min-h-10 rounded-full bg-primary-soft px-4 font-bold text-ink hover:bg-primary/20 hover:text-ink data-[state=on]:bg-primary data-[state=on]:text-white",
        className,
      )}
      {...props}
    />
  );
}

export { Choice, Choices };
