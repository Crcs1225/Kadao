"use client";

import Link, { useLinkStatus } from "next/link";
import { useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { Loading } from "./loading";

function NavigationStatus() {
  const { pending } = useLinkStatus();
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  const drawer = pending ? anchor?.closest("dialog[open]") : null;

  return (
    <>
      <span ref={setAnchor} hidden />
      {pending && createPortal(
        <Loading
          label="Opening page…"
          className={`pointer-events-none inset-x-0 z-[100] mx-auto w-max rounded-card border border-line bg-white px-4 py-2 font-semibold shadow-soft ${drawer ? "absolute bottom-4" : "fixed bottom-20 md:bottom-6"}`}
        />,
        drawer ?? document.body,
      )}
    </>
  );
}

export function NavigationLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <NavigationStatus />
    </Link>
  );
}
