import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";

import { Alert, btn, Pill, Section } from "@/components/ui/console-ui";

import { useAction } from "./use-action";

export function ReportsPanel() {
  const reports = useQuery(api.admin.reports, {});
  const resolve = useMutation(api.admin.resolveReport);
  const setStatus = useMutation(api.admin.setDriverStatus);
  const { error, pending, run } = useAction();
  if (!reports) return <p className="text-muted">Loading…</p>;
  return (
    <Section title="Reports" count={reports.filter((r) => r.status === "open").length}>
      {error ? <Alert>{error}</Alert> : null}
      {reports.length === 0 ? <p className="text-sm text-muted">No reports.</p> : null}
      <ul className="space-y-3">
        {reports.map((r) => (
          <li key={r._id} className={`rounded-card border p-4 ${r.status === "open" && r.serious ? "border-danger" : "border-line"}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Pill tone={r.serious ? "danger" : "warning"}>{r.categoryLabel}</Pill>
              <Pill tone={r.status === "open" ? "primary" : "neutral"}>{r.status}</Pill>
              <span className="text-muted">
                {new Date(r._creationTime).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })} · by {r.reporterFirstName}
                {r.tripCode ? ` · trip ${r.tripCode}` : ""}
              </span>
            </div>
            <p className="mt-2 text-sm">
              Driver <b>{r.driverName}</b> ({r.plate}) · {r.driverStatus}
            </p>
            {r.text ? <p className="mt-1 text-sm text-ink">“{r.text}”</p> : null}
            {r.photoUrls.length > 0 ? (
              <div className="mt-2 flex gap-2">
                {r.photoUrls.map((u) => (
                  // eslint-disable-next-line @next/next/no-img-element -- signed Convex storage URL; next/image would need remote config per deployment
                  <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Report photo" className="h-24 w-24 rounded-input object-cover" /></a>
                ))}
              </div>
            ) : null}
            {r.status === "open" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.driverStatus === "suspended" ? (
                  <button disabled={pending} className={btn.soft} onClick={() => void run(() => setStatus({ driverId: r.driverId as Id<"drivers">, status: "approved" }))}>
                    Reinstate driver
                  </button>
                ) : (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: r.driverId as Id<"drivers">, status: "suspended" }))}>
                    Suspend driver
                  </button>
                )}
                <button disabled={pending} className={btn.primary} onClick={() => void run(() => resolve({ reportId: r._id }))}>
                  Mark resolved
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}
