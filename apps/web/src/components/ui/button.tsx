import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/cn";

/**
 * shadcn/ui Button in Kadao's look. Phones get 44 px tap targets (`default`, `lg`); `default` is compact on desktop
 * consoles. `lg` is the rounder, larger button of the tourist area and the public site.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 text-sm whitespace-normal transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary font-bold text-primary-foreground hover:bg-primary/85",
        destructive: "bg-destructive font-bold text-white hover:bg-destructive/90 focus-visible:ring-destructive/20",
        outline: "border border-line bg-white font-semibold text-ink hover:bg-cream",
        /** Kadao's light-blue button. */
        soft: "bg-primary-soft font-semibold text-primary hover:bg-primary-soft/70",
        secondary: "bg-secondary font-semibold text-secondary-foreground hover:bg-secondary/80",
        ghost: "font-semibold hover:bg-cream hover:text-ink",
        link: "font-semibold text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-11 rounded-input px-4 py-1.5 md:min-h-9",
        sm: "min-h-9 gap-1.5 rounded-input px-3 py-1",
        lg: "min-h-11 rounded-2xl px-5 py-2 text-base",
        icon: "size-11 rounded-input md:size-9",
        "icon-sm": "size-9 rounded-input",
      },
    },
    compoundVariants: [{ variant: "default", size: "lg", className: "shadow-cta" }],
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({ className, variant = "default", size = "default", asChild = false, ...props }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" data-variant={variant} data-size={size} className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
