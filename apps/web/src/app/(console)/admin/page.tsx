import { BOLINAO_PILOT, formatPeso } from "@kadao/core";

import { ConsolePage } from "@/components/console-page";

export default function AdminPage() {
  const t = BOLINAO_PILOT;
  const rows: [string, string][] = [
    ["Accept window", `${t.queue.acceptWindowSeconds}s`],
    ["Free skips per day", String(t.queue.freeSkipsPerDay)],
    ["Booking fee", formatPeso(t.fees.bookingFee)],
    ["Driver share of fee", formatPeso(t.fees.driverShareOfBookingFee)],
    ["Tour service fee", formatPeso(t.fees.tourServiceFee)],
    ["Advance deposit", `${t.fees.depositPercent}%`],
    ["Tour cutoff", t.tours.cutoffTime],
    ["Overtime per hour", formatPeso(t.tours.overtimePerHour)],
  ];
  return (
    <ConsolePage role="admin">
      <section className="rounded-lg border border-black/10 p-4 dark:border-white/10">
        <h2 className="mb-2 font-medium">Tenant settings: {t.name}</h2>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">Example values from the business plan, pending TODA agreement and LGU approval.</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-zinc-600 dark:text-zinc-400">{k}</dt>
              <dd className="tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    </ConsolePage>
  );
}
