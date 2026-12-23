"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { TrendingUp } from "lucide-react";

import { dashboardCard } from "@/components/ui/dashboard";
import { peso } from "@/lib/format";

/** "Was 10, now 15" as +50 %. */
function change(now: number, before: number) {
  if (before === 0) return now > 0 ? "new" : "";
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

/** G-09: what Kadao brought this partner in the last 30 days (their own numbers only). */
export function PartnerTrafficCard() {
  const t = useQuery(api.traffic.mine, {});
  if (!t) return null;
  const bookings = t.bookings + t.booked;
  const stats: [string, number, number][] = t.kind === "driver"
    ? [["Rides", bookings, t.previous.bookings + t.previous.booked]]
    : [["Page views", t.views, t.previous.views], ["Visitors", t.visitors, t.previous.visitors], ["Inquiries", t.inquiries, t.previous.inquiries], ["Bookings", bookings, t.previous.bookings + t.previous.booked]];
  return (
    <section aria-labelledby="traffic-title" className={`${dashboardCard} p-5 sm:p-6`}>
      <h2 id="traffic-title" className="flex items-center gap-2 text-lg font-bold text-ink"><TrendingUp size={20} className="text-primary" aria-hidden />Traffic Kadao sent you</h2>
      <p className="text-xs text-muted">Last 30 days, compared with the 30 before</p>
      <dl className={`mt-3 grid gap-3 ${stats.length > 1 ? "grid-cols-2" : ""}`}>
        {stats.map(([label, now, before]) => (
          <div key={label} className="rounded-2xl bg-cream p-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-2xl font-extrabold tabular-nums text-ink">{now} <span className="text-xs font-semibold text-muted">{change(now, before)}</span></dd>
          </div>
        ))}
      </dl>
      {t.bookingValue + t.bookedValue > 0 ? <p className="mt-3 text-sm text-ink">Booking value: <b>{peso(t.bookingValue + t.bookedValue)}</b></p> : null}
      {t.sources.length ? <p className="mt-2 text-xs text-muted">Top sources: {t.sources.map((s) => `${s.name} (${s.views})`).join(", ")}</p> : null}
      <p className="mt-2 text-xs text-muted">You also get a short summary on the 1st of each month.</p>
    </section>
  );
}
