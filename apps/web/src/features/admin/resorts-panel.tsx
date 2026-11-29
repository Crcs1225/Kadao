import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday } from "@/lib/format";

import { useAction } from "./use-action";

export function ResortsPanel() {
  const resorts = useQuery(api.admin.resorts, { onDate: manilaToday() });
  const setPermit = useMutation(api.admin.setResortPermit);
  const { error, pending, run } = useAction();
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  if (!resorts) return <p className="text-muted">Loading…</p>;
  return (
    <Section title="Resorts" count={resorts.length}>
      <p className="mb-3 text-sm text-muted">The tier follows the permit: a valid permit on file is Verified (online booking); in process or expired is Permit pending; none is Unverified (inquiry only).</p>
      {error ? <Alert>{error}</Alert> : null}
      <ul className="divide-y divide-line">
        {resorts.map((r) => {
          const date = expiry[r._id] ?? r.permit?.expiresOn ?? "";
          return (
            <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-52 flex-1">
                <b>{r.name}</b> <Pill tone={TIER_PILL[r.tier].tone}>{TIER_PILL[r.tier].label}</Pill>
                <span className="block text-xs text-muted">{r.permit ? `Permit ${r.permit.status === "on_file" ? "on file" : "in process"}${r.permit.expiresOn ? `, expires ${r.permit.expiresOn}` : ""}` : "No permit information"}</span>
              </span>
              <input aria-label={`Permit expiry for ${r.name}`} className={`${field} h-8 w-40`} type="date" value={date} onChange={(e) => setExpiry({ ...expiry, [r._id]: e.target.value })} />
              <button disabled={pending || !date} className={btn.soft} onClick={() => void run(() => setPermit({ resortId: r._id, permit: { status: "on_file", expiresOn: date } }))}>
                Permit on file
              </button>
              <button disabled={pending} className={btn.outline} onClick={() => void run(() => setPermit({ resortId: r._id, permit: { status: "in_process", expiresOn: null } }))}>
                In process
              </button>
              <button disabled={pending} className={btn.outline} onClick={() => void run(() => setPermit({ resortId: r._id, permit: null }))}>
                None
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
