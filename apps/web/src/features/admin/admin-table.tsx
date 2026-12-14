import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { Table } from "@/components/ui/table";

export const adminTableHeader = "bg-slate-50 text-left text-[10px] font-bold uppercase tracking-widest text-muted";
export const adminTableRows = "divide-y divide-line [&_td]:align-middle";

export function AdminTable({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto focus-visible:outline-primary">
      <Table className={cn("w-full text-left text-sm", className)}>{children}</Table>
    </div>
  );
}

/** Status/area filter chips used above admin tables (same look as the driver and report filters). */
export const adminFilterPill = (active: boolean) =>
  `min-h-10 rounded-full px-4 text-sm font-bold transition ${active ? "bg-primary text-white" : "bg-primary-soft text-ink hover:bg-primary/20"}`;

/** Rounded search box and compact rounded controls in an admin table header. */
export const adminSearchInput = "h-10 min-h-10 w-full rounded-full border-0 bg-slate-100 py-2 pr-4 pl-10 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/20";
export const adminControl = "h-10 rounded-full border border-line bg-white px-4 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/20";
