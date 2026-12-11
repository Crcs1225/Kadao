"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ArrowRight, Banknote, HandCoins, Undo2, Wallet } from "lucide-react";
import Link from "next/link";

import { DashboardMetric } from "@/components/ui/dashboard";
import { manilaToday, peso } from "@/lib/format";

import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { BarChart, ChartCard, count, DonutChart, SalesTrend } from "./analytics-charts";
import { Loading } from "@/components/ui/loading";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type SalesRange = 1 | 7 | 30 | 90;
export const SALES_RANGES: { days: SalesRange; label: string }[] = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

const rangeText = (days: SalesRange) => (days === 1 ? "Today (Manila)" : `Last ${days} days`);

/**
 * Sales totals for bookings made in the range. `compact` (Analytics page) shows the headline
 * numbers and the trend; the Sales page adds the breakdowns.
 */
export function SalesOverview({ days, compact = false }: { days: SalesRange; compact?: boolean }) {
  const data = useQuery(api.sales.summary, { days, onDate: manilaToday() });
  if (data === undefined) return <Loading label="Loading sales…" />;
  const t = data.totals;

  return (
    <div className="space-y-6">
      {data.limited ? (
        <p role="status" className="rounded-input bg-warning-soft p-3 text-sm text-ink">Partial totals: this range has more than 2,000 bookings. Choose a shorter range for exact figures.</p>
      ) : null}
      <section aria-label="Sales totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetric label="Net booking fees" value={peso(t.netFees)} hint={`${count.format(t.paidBookings)} paid bookings · ${rangeText(days)}`}
          icon={<Wallet className="size-12 rounded-2xl bg-primary-soft p-3 text-primary" aria-hidden="true" />} />
        <DashboardMetric label="Kadao revenue" value={peso(t.platformRevenue)} hint={`Earned on completed trips · ${peso(t.pendingFees)} still open`}
          icon={<Banknote className="size-12 rounded-2xl bg-success-soft p-3 text-success" aria-hidden="true" />} />
        <DashboardMetric label="Driver earnings" value={peso(t.driverFeeShare)} hint="Owed to drivers for earned trips (paid weekly)"
          icon={<HandCoins className="size-12 rounded-2xl bg-accent/25 p-3 text-ink" aria-hidden="true" />} />
        <DashboardMetric label="Refunded" value={peso(t.refunded)} hint={`${count.format(t.byState.refunded)} cancelled after payment`}
          icon={<Undo2 className="size-12 rounded-2xl bg-pink/40 p-3 text-ink" aria-hidden="true" />} />
      </section>

      <section aria-label="Restaurant and stay payments" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <DashboardMetric label="Restaurant, event and stay fees" value={peso(data.marketplace.kadaoFees)} hint={`Kadao's booking fees · ${count.format(data.marketplace.orders)} orders, ${count.format(data.marketplace.stays)} stay and ${count.format(data.marketplace.events)} event deposits`}
          icon={<Banknote className="size-12 rounded-2xl bg-success-soft p-3 text-success" aria-hidden="true" />} />
        <DashboardMetric label="Paid to businesses" value={peso(data.marketplace.businessShare)} hint="Meals, delivery and deposits through the gateway. Not Kadao revenue."
          icon={<HandCoins className="size-12 rounded-2xl bg-accent/25 p-3 text-ink" aria-hidden="true" />} />
        <DashboardMetric label="Refunded to customers" value={peso(data.marketplace.refunded)} hint="Declined, unanswered or cancelled orders, back to the original method"
          icon={<Undo2 className="size-12 rounded-2xl bg-pink/40 p-3 text-ink" aria-hidden="true" />} />
      </section>

      <ChartCard title="Sales trend" hint="Booking fees net of refunds, and Kadao's share once trips are completed. By booking date, Manila time.">
        <SalesTrend days={data.trend} format={peso} />
      </ChartCard>

      {compact ? (
        <Link href="/admin/sales" className="inline-flex items-center gap-2 text-sm font-bold text-primary underline underline-offset-4">
          Open sales and transactions <ArrowRight size={15} aria-hidden="true" />
        </Link>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <ChartCard title="How fees were paid" hint={`${peso(t.collectedOnline)} new money online; credit is money tourists already had with Kadao.`}>
            <DonutChart format={peso} items={[
              { label: "GCash", value: t.byMethod.gcash },
              { label: "Maya", value: t.byMethod.maya },
              { label: "Credit used", value: t.byMethod.credit },
              { label: "Paid by resorts", value: t.byMethod.resort },
            ]} />
          </ChartCard>
          <ChartCard title="Where fees ended" hint="Number of paid bookings by outcome.">
            <BarChart items={[
              { label: "Earned", value: t.byState.earned },
              { label: "Open trip", value: t.byState.pending },
              { label: "Refunded", value: t.byState.refunded },
            ]} />
          </ChartCard>
          <ChartCard title="Rides and tours" hint="Net fees and Kadao revenue by booking type.">
            <AdminTable label="Sales by booking type" className="tabular-nums">
              <TableHeader className={adminTableHeader}>
                <TableRow>
                  <TableHead scope="col" className="px-4 py-3">Type</TableHead>
                  <TableHead scope="col" className="px-4 py-3 text-right">Paid</TableHead>
                  <TableHead scope="col" className="px-4 py-3 text-right">Net fees</TableHead>
                  <TableHead scope="col" className="px-4 py-3 text-right">Revenue</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={adminTableRows}>
                {(["ride", "tour"] as const).map((k) => (
                  <TableRow key={k} className="hover:bg-slate-50">
                    <TableHead scope="row" className="px-4 py-3 text-left font-semibold">{k === "ride" ? "Rides" : "Tours"}</TableHead>
                    <TableCell className="px-4 py-3 text-right">{count.format(t.byKind[k].bookings)}</TableCell>
                    <TableCell className="px-4 py-3 text-right">{peso(t.byKind[k].netFees)}</TableCell>
                    <TableCell className="px-4 py-3 text-right">{peso(t.byKind[k].platformRevenue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </AdminTable>
          </ChartCard>
          <ChartCard title="Top destinations and tours" hint="By net booking fees.">
            {data.top.length ? <BarChart format={peso} items={data.top.map((row) => ({ label: row.label, value: row.netFees }))} /> : <p className="text-sm text-muted">No paid bookings in this range.</p>}
          </ChartCard>
          <ChartCard title="Cash outside Kadao" hint="Paid in cash at the trip or tour (older cash-fare rides, agreed extras, guides). Shown for reconciliation; not Kadao revenue.">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-2xl bg-slate-50 p-4"><dt className="text-muted">Fares and overtime to drivers</dt><dd className="mt-1 text-xl font-bold tabular-nums">{peso(t.cashToDrivers)}</dd></div>
              <div className="rounded-2xl bg-slate-50 p-4"><dt className="text-muted">Completed guide tours</dt><dd className="mt-1 text-xl font-bold tabular-nums">{peso(data.guideCash)}</dd></div>
            </dl>
          </ChartCard>
        </div>
      )}
    </div>
  );
}
