import type { ReactNode } from "react";

export function SidebarGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div data-slot="sidebar-group" className="min-w-0">
      <h2 data-slot="sidebar-group-label" className="px-3 pb-1 text-xs font-semibold text-muted">{label}</h2>
      <ul data-slot="sidebar-menu" className="space-y-1">{children}</ul>
    </div>
  );
}
