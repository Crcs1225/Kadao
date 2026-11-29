import type { ReactNode } from "react";

import { Card, CardContent } from "./card";

export const dashboardCard = "min-w-0 rounded-[2rem] border border-slate-100 bg-white shadow-[0_4px_20px_-2px_rgba(58,134,255,0.07)]";

export function DashboardColumns({ children, columns = "lg:grid-cols-3" }: { children: ReactNode; columns?: string }) {
  return <div className={`grid items-start gap-6 ${columns}`}>{children}</div>;
}

export function DashboardHeading({ title, icon, action }: { title: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-3 text-lg font-bold text-ink">{icon}{title}</h2>
      {action}
    </div>
  );
}

export function DashboardMetric({ label, value, hint, icon, caption }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; caption?: ReactNode }) {
  return (
    <Card className={dashboardCard}>
      <CardContent className="p-5 sm:p-6">
        {icon || caption ? (
          <div className="mb-4 flex items-start justify-between gap-2">
            {icon}
            {caption ? <span className="ml-auto text-right text-xs font-bold text-muted">{caption}</span> : null}
          </div>
        ) : null}
        <p className="text-sm font-medium text-muted">{label}</p>
        <p className="mt-1 break-words text-2xl font-bold tabular-nums text-ink xl:text-3xl">{value}</p>
        {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}
