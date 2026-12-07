"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";

import { manilaDateTime, pesoExact } from "@/lib/format";

/** The driver's part of the booking fees: what Kadao owes now and the payments recorded. */
export function DriverFeeShareCard() {
  const data = useQuery(api.driverSettlements.mine, {});
  if (!data) return null;
  return (
    <section aria-labelledby="fee-share-title" className="mx-auto mb-6 max-w-3xl rounded-[2rem] border border-line bg-white p-6 shadow-soft">
      <h2 id="fee-share-title" className="text-lg font-bold text-ink">Your trip earnings</h2>
      <p className="mt-1 text-sm text-muted">For each trip paid online: the fare less Kadao&apos;s commission, plus your part of the booking fee. Kadao pays you weekly outside the app (cash, GCash, Maya or bank), as agreed in your driver contract.</p>
      <p className="mt-3 text-2xl font-extrabold tabular-nums text-ink">{pesoExact(data.owed)} <span className="text-sm font-semibold text-muted">owed for {data.trips} trip{data.trips === 1 ? "" : "s"}</span></p>
      {data.history.length ? (
        <ul className="mt-3 space-y-1 text-sm text-muted">
          {data.history.map((h) => <li key={h.at}>{manilaDateTime(h.at)} · {pesoExact(h.amount)} for {h.trips} trips · {h.method} · {h.reference}</li>)}
        </ul>
      ) : null}
    </section>
  );
}
