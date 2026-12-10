"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const hidden = (element: Element) => {
  for (let e: Element | null = element; e; e = e.parentElement) if (getComputedStyle(e).display === "none") return true;
  return false;
};

/**
 * Next.js keeps the page you left hidden in the document (cacheComponents). A modal `<dialog>` still open
 * there, such as the phone menu whose link was tapped, is invisible but keeps the new page untouchable.
 * After each navigation, close the ones on hidden pages.
 */
export function ModalGuard() {
  const pathname = usePathname();
  useEffect(() => {
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) if (hidden(dialog)) dialog.close();
  }, [pathname]);
  return null;
}
