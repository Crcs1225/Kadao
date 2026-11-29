import type { ComponentProps, ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/cn";

// shadcn/ui Card slots, themed with Kadao's existing tokens.
export function Card({ as: Element = "div", className, ...props }: ComponentPropsWithoutRef<"div"> & { as?: "div" | "section" }) {
  return <Element data-slot="card" className={cn("min-w-0 rounded-card border border-line bg-white text-ink shadow-soft", className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("min-w-0", className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("flex flex-wrap items-center gap-2", className)} {...props} />;
}
