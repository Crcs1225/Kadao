import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export const adminTableHeader = "bg-slate-50 text-left text-[10px] font-bold uppercase tracking-widest text-muted";
export const adminTableRows = "divide-y divide-line [&_td]:align-middle";

export function AdminTable({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto focus-visible:outline-primary">
      <table className={cn("w-full text-left text-sm", className)}>{children}</table>
    </div>
  );
}
