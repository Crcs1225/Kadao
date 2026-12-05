"use client";

import { useEffect, useRef } from "react";

type Status = "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";

/**
 * Lazy loading for paginated lists: returns a ref for an element placed after the list. When it
 * comes within `margin` of the viewport and more can be loaded, `onLoad` runs (once per page). The
 * list keeps a visible button too, for keyboards, screen readers and browsers without the observer.
 */
export function useAutoLoad(status: Status, onLoad: () => void, margin = "600px") {
  const ref = useRef<HTMLDivElement | null>(null);
  const load = useRef(onLoad);
  useEffect(() => {
    load.current = onLoad;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || status !== "CanLoadMore" || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        load.current();
      }
    }, { rootMargin: margin });
    observer.observe(el);
    return () => observer.disconnect();
  }, [status, margin]);
  return ref;
}
