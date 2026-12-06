"use client";

import { useAutoLoad } from "@/components/ui/auto-load";
import { btn } from "@/components/ui/console-ui";

const PAGE_SIZE = 10;

/** More rows load on their own as the list scrolls near its end; the button stays as a fallback. */
export function AdminLoadMore({ status, loadMore, label, searching = false, automatic = true }: {
  status: "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";
  loadMore: (count: number) => void;
  label: string;
  searching?: boolean;
  automatic?: boolean;
}) {
  const size = searching ? 50 : PAGE_SIZE;
  const ref = useAutoLoad(automatic ? status : "Exhausted", () => loadMore(size));
  if (status === "LoadingFirstPage" || status === "Exhausted") return null;
  return (
    <div ref={ref} className="border-t border-line px-5 py-4 sm:px-8">
      <button type="button" className={btn.outline} disabled={status === "LoadingMore"} onClick={() => loadMore(size)}>
        {status === "LoadingMore" ? "Loading…" : searching ? `Search more ${label}` : `Load more ${label}`}
      </button>
    </div>
  );
}
