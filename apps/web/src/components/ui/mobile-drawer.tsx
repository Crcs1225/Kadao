"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Button } from "./button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "./sheet";

/** Tailwind needs literal class names, so each breakpoint maps to fixed classes. */
const HIDE_AT = { sm: "sm:hidden", md: "md:hidden", lg: "lg:hidden" } as const;
type Breakpoint = keyof typeof HIDE_AT;

/**
 * A menu button that slides a navigation drawer in from the left (shadcn/ui Sheet): focus stays inside it, Escape,
 * the dimmed backdrop or following a link closes it, and the page behind does not scroll. From `hideAt` up, the
 * button is hidden: the layout shows its desktop navigation instead.
 */
export function NavDrawer({ brand, label, hideAt, footer, children }: {
  /** Shown at the top of the drawer. */
  brand: ReactNode;
  /** Accessible name of the navigation, e.g. "Admin sections". */
  label: string;
  hideAt: Breakpoint;
  /** Pinned to the bottom of the drawer (account, sign out). */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Following a link inside the drawer changes the path: close the drawer then.
  const [shownAt, setShownAt] = useState(pathname);
  if (shownAt !== pathname) {
    setShownAt(pathname);
    setOpen(false);
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className={`text-ink ${HIDE_AT[hideAt]}`}>
          <Menu className="size-6" aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        data-drawer=""
        showCloseButton={false}
        aria-describedby={undefined}
        className="w-[min(20rem,85vw)] gap-0 p-0 pb-[env(safe-area-inset-bottom)] sm:max-w-none"
        // A link to this same page (or a part of it, like "Get the app") does not change the path.
        onClick={(event) => {
          const link = (event.target as Element).closest("a");
          if (link && link.origin === window.location.origin && link.pathname === window.location.pathname) setOpen(false);
        }}
      >
        <SheetTitle className="sr-only">{label}</SheetTitle>
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
          <div className="flex min-w-0 items-center gap-2">{brand}</div>
          <SheetClose asChild>
            <Button variant="ghost" size="icon" aria-label="Close menu" className="text-ink">
              <X className="size-6" aria-hidden />
            </Button>
          </SheetClose>
        </div>
        <nav aria-label={label} className="min-h-0 flex-1 overflow-y-auto p-4">
          {children}
        </nav>
        {footer ? <div className="shrink-0 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
      </SheetContent>
    </Sheet>
  );
}

/**
 * Phone and tablet navigation for an app area: a sticky top bar (brand + menu button) and the
 * drawer. Hidden from `hideAt` up.
 */
export function MobileDrawer({ brand, label, hideAt, barEnd, footer, children }: {
  brand: ReactNode;
  label: string;
  hideAt: Breakpoint;
  /** Optional extra controls on the bar, left of the menu button. */
  barEnd?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <header className={`sticky top-0 z-40 flex h-14 items-center justify-between gap-2 border-b border-line bg-white px-4 ${HIDE_AT[hideAt]}`}>
      <div className="flex min-w-0 items-center gap-2">{brand}</div>
      <div className="flex items-center gap-1">
        {barEnd}
        <NavDrawer brand={brand} label={label} hideAt={hideAt} footer={footer}>
          {children}
        </NavDrawer>
      </div>
    </header>
  );
}
