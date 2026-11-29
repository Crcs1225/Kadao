import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";

import { Alert, btn, Pill, Section } from "@/components/ui/console-ui";

import { useAction } from "./use-action";

const DRIVER_TONE = { pending: "warning", approved: "success", suspended: "danger", rejected: "neutral" } as const;

export function DriversPanel() {
  const drivers = useQuery(api.admin.drivers, {});
  const setStatus = useMutation(api.admin.setDriverStatus);
  const { error, pending, run } = useAction();
  if (!drivers) return <p className="text-muted">Loading…</p>;
  return (
    <Section title="Drivers" count={drivers.length}>
      {error ? <Alert>{error}</Alert> : null}
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-muted">
          <tr>
            <th className="py-1">Driver</th>
            <th>TODA no. / plate</th>
            <th>Status</th>
            <th>Rating</th>
            <th />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {drivers.map((d) => (
            <tr key={d._id}>
              <td className="py-2">
                <b>{d.name}</b> <span className="text-xs text-muted">@{d.username}</span>
                {!d.hasSmartphone ? <span className="ml-1 text-xs text-warning">· no smartphone</span> : null}
              </td>
              <td>
                {d.todaMemberNo} · {d.plate}
              </td>
              <td>
                <Pill tone={DRIVER_TONE[d.status]}>{d.status}</Pill>
              </td>
              <td>{d.tripCount > 0 ? `${d.rating.toFixed(1)} ★ · ${d.tripCount} trips` : "—"}</td>
              <td className="space-x-2 text-right">
                {d.status !== "approved" ? (
                  <button disabled={pending} className={btn.soft} onClick={() => void run(() => setStatus({ driverId: d._id, status: "approved" }))}>
                    {d.status === "suspended" ? "Reinstate" : "Approve"}
                  </button>
                ) : null}
                {d.status === "pending" ? (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: d._id, status: "rejected" }))}>
                    Reject
                  </button>
                ) : null}
                {d.status === "approved" ? (
                  <button disabled={pending} className={btn.outline} onClick={() => void run(() => setStatus({ driverId: d._id, status: "suspended" }))}>
                    Suspend
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
