"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";

/** Tailwind needs literal class names, so each breakpoint maps to fixed classes. */
const HIDE_AT = { sm: "sm:hidden", md: "md:hidden", lg: "lg:hidden" } as const;
type Breakpoint = keyof typeof HIDE_AT;

/**
 * A menu button that slides a navigation drawer in from the left. Built on a modal `<dialog>`, so
 * focus stays inside it, Escape closes it and the page behind is inert (and does not scroll, see
 * globals.css). Tapping the dimmed backdrop or following a link closes it too. From `hideAt` up,
 * both the button and the drawer are hidden: the layout shows its desktop navigation instead.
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
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const id = useId();

  // Following a link inside the drawer changes the path: close the drawer then.
  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);

  // However it closes (link, Escape, backdrop, button), the page scrolls again.
  useEffect(() => {
    const d = dialog.current;
    const unlock = () => document.documentElement.removeAttribute("data-drawer-open");
    d?.addEventListener("close", unlock);
    return () => {
      d?.removeEventListener("close", unlock);
      unlock();
    };
  }, []);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-controls={id}
        aria-label="Open menu"
        onClick={() => {
          document.documentElement.setAttribute("data-drawer-open", "");
          dialog.current?.showModal();
          // Start on the close button rather than the brand link at the top of the drawer.
          closeButton.current?.focus();
        }}
        className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-cream ${HIDE_AT[hideAt]}`}
      >
        <Menu size={24} aria-hidden />
      </button>

      <dialog
        ref={dialog}
        id={id}
        aria-label={label}
        data-drawer=""
        // A click on the dialog element itself (not its content) is a click on the backdrop.
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
          // A link to this same page (or a part of it, like "Get the app") does not change the path.
          const link = (event.target as Element).closest("a");
          if (link && link.origin === window.location.origin && link.pathname === window.location.pathname) event.currentTarget.close();
        }}
        className={`fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(20rem,85vw)] max-w-none -translate-x-full bg-white p-0 text-ink shadow-xl will-change-transform transition-[translate,overlay,display] transition-discrete duration-200 ease-out backdrop:bg-ink/0 backdrop:transition-[background-color,overlay,display] backdrop:transition-discrete backdrop:duration-200 open:translate-x-0 open:backdrop:bg-ink/45 starting:open:-translate-x-full starting:open:backdrop:bg-ink/0 motion-reduce:transition-none ${HIDE_AT[hideAt]}`}
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
            <div className="flex min-w-0 items-center gap-2">{brand}</div>
            <button
              ref={closeButton}
              type="button"
              aria-label="Close menu"
              onClick={() => dialog.current?.close()}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-cream"
            >
              <X size={24} aria-hidden />
            </button>
          </div>
          <nav aria-label={label} className="min-h-0 flex-1 overflow-y-auto p-4">
            {children}
          </nav>
          {footer ? <div className="shrink-0 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
        </div>
      </dialog>
    </>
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
