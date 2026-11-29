"use client";

import { btn } from "@/components/ui/console-ui";

const PAGE_SIZE = 10;

export function AdminLoadMore({ status, loadMore, label, searching = false }: {
  status: "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";
  loadMore: (count: number) => void;
  label: string;
  searching?: boolean;
}) {
  if (status === "LoadingFirstPage" || status === "Exhausted") return null;
  return (
    <div className="border-t border-line px-5 py-4 sm:px-8">
      <button type="button" className={btn.outline} disabled={status === "LoadingMore"} onClick={() => loadMore(searching ? 50 : PAGE_SIZE)}>
        {status === "LoadingMore" ? "Loading…" : searching ? `Search more ${label}` : `Load more ${label}`}
      </button>
    </div>
  );
}
