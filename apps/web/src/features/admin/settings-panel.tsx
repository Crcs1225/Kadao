"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";

import { Card, CardHeader } from "@/components/ui/card";
import { Alert, btn, field, Pill } from "@/components/ui/console-ui";
import { manilaToday, peso } from "@/lib/format";

import { toCentavos } from "./money-input";
import { AdminLoadMore } from "./admin-pagination";
import { AdminTable, adminTableHeader, adminTableRows } from "./admin-table";
import { useAction } from "./use-action";
import { PageLoading } from "@/components/ui/loading";

export function SettingsPanel() {
  const data = useQuery(api.admin.settings, { onDate: manilaToday() });
  const create = useMutation(api.admin.createSettingsVersion);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState<number | null>(null);

  const { results: rows, status, loadMore } = usePaginatedQuery(api.admin.settingsPage, {}, { initialNumItems: 10 });
  if (!data) return <PageLoading />;
  const s = data.inForceSettings ?? data.versions[0]?.settings;
  const values =
    form ??
    (s
      ? {
          acceptWindowSeconds: String(s.queue.acceptWindowSeconds),
          freeSkipsPerDay: String(s.queue.freeSkipsPerDay),
          pickupTravelMinutes: String(s.queue.pickupTravelMinutes ?? 15),
          pickupGraceMinutes: String(s.queue.pickupGraceMinutes ?? 10),
          missedOffersBeforeCheckout: String(s.queue.missedOffersBeforeCheckout ?? 3),
          bookingFee: String(s.fees.bookingFee / 100),
          driverShareOfBookingFee: String(s.fees.driverShareOfBookingFee / 100),
          tourServiceFee: String(s.fees.tourServiceFee / 100),
          depositPercent: String(s.fees.depositPercent),
          cutoffTime: s.tours.cutoffTime,
          overtimePerHour: String(s.tours.overtimePerHour / 100),
          effectiveFrom: manilaToday(),
          approvalRef: "",
        }
      : {});
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...values, [k]: e.target.value });
  const input = (k: string, label: string, hint: string, type = "number") => (
    <label className="grid gap-1 text-sm font-semibold text-ink">
      {label}
      <input className={field} type={type} step="any" value={values[k] ?? ""} onChange={set(k)} />
      <span className="text-xs font-normal text-muted">{hint}</span>
    </label>
  );

  return (
    <div className="space-y-6">
      <Card as="section" aria-labelledby="settings-editor" className="overflow-hidden rounded-[2.5rem]">
        <CardHeader className="justify-between border-b border-line px-5 py-6 sm:px-8">
          <h2 id="settings-editor" className="text-lg font-bold">New settings version</h2>
          {data.inForceVersion !== null ? <Pill tone="success">v{data.inForceVersion} in force today</Pill> : null}
        </CardHeader>
        <form
          className="divide-y divide-line px-5 sm:px-8"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(null);
            void run(async () => {
              const r = await create({
                effectiveFrom: values.effectiveFrom!,
                approvalRef: values.approvalRef!,
                acceptWindowSeconds: Number(values.acceptWindowSeconds),
                freeSkipsPerDay: Number(values.freeSkipsPerDay),
                pickupTravelMinutes: Number(values.pickupTravelMinutes),
                pickupGraceMinutes: Number(values.pickupGraceMinutes),
                missedOffersBeforeCheckout: Number(values.missedOffersBeforeCheckout),
                bookingFee: toCentavos(values.bookingFee!),
                driverShareOfBookingFee: toCentavos(values.driverShareOfBookingFee!),
                tourServiceFee: toCentavos(values.tourServiceFee!),
                depositPercent: Number(values.depositPercent),
                cutoffTime: values.cutoffTime!,
                overtimePerHour: toCentavos(values.overtimePerHour!),
              });
              setSaved(r.version);
              setForm(null);
            });
          }}
        >
          <SettingsGroup title="Fees and deposits">
            {input("bookingFee", "Booking fee (₱)", "Paid online by the tourist for each ride.")}
            {input("driverShareOfBookingFee", "Driver share of the fee (₱)", "Cannot exceed the booking fee.")}
            {input("tourServiceFee", "Tour service fee (₱)", "Paid online for tour packages.")}
            {input("depositPercent", "Advance deposit (%)", "Phase 2 advance bookings.")}
          </SettingsGroup>
          <SettingsGroup title="Driver queue">
            {input("acceptWindowSeconds", "Accept window (seconds)", "10–120 seconds under the TODA agreement.")}
            {input("freeSkipsPerDay", "Free skips per day", "0–10 declines that keep the driver's place.")}
            {input("pickupTravelMinutes", "Driver travel time (minutes)", "5–120. Expected time for an assigned driver to reach the pickup.")}
            {input("pickupGraceMinutes", "Grace time (minutes)", "0–60. After travel + grace, the tourist can ask for another driver or cancel.")}
            {input("missedOffersBeforeCheckout", "Missed offers before check-out", "1–10 offers in a row with no answer take the driver out of the line.")}
          </SettingsGroup>
          <SettingsGroup title="Tour rules">
            {input("cutoffTime", "Tour cutoff", "Local time, HH:mm.", "text")}
            {input("overtimePerHour", "Overtime per started hour (₱)", "Charged only if the tourist confirms.")}
          </SettingsGroup>
          <SettingsGroup title="Approval and schedule">
            {input("effectiveFrom", "Effective from", "Today or later.", "date")}
            {input("approvalRef", "Approval reference", "Ordinance or resolution number.", "text")}
          </SettingsGroup>
          <div className="space-y-3 py-5">
            {error ? <Alert>{error}</Alert> : null}
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={pending || !values.approvalRef?.trim()} className={btn.primary}>
                {pending ? "Saving…" : "Save as new version"}
              </button>
              {saved ? <span role="status" className="text-sm text-success">Saved as v{saved}. New quotes use it from its effective date.</span> : null}
            </div>
          </div>
        </form>
      </Card>
      <Card as="section" aria-labelledby="settings-history" className="overflow-hidden rounded-[2.5rem]">
        <CardHeader className="border-b border-line px-5 py-6 sm:px-8">
          <h2 id="settings-history" className="text-lg font-bold">Version history</h2>
        </CardHeader>
        <AdminTable label="Settings versions" className="min-w-[48rem] [&_td]:px-4 [&_td]:py-4 [&_td:first-child]:pl-5 [&_th]:px-4 [&_th]:py-4 [&_th:first-child]:pl-5 sm:[&_td:first-child]:pl-8 sm:[&_th:first-child]:pl-8">
            <thead className={adminTableHeader}>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Effective from</th>
                <th scope="col">Approval reference</th>
                <th scope="col">Booking fee / driver share</th>
                <th scope="col">Accept window / free skips</th>
                <th scope="col">Tour cutoff / overtime</th>
              </tr>
            </thead>
            <tbody className={adminTableRows}>
              {rows?.map((v) => (
                <tr key={v.version} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap font-bold">
                    v{v.version} {v.version === data.inForceVersion ? <Pill tone="success">in force</Pill> : null}
                  </td>
                  <td className="whitespace-nowrap tabular-nums">{v.effectiveFrom}</td>
                  <td className="break-words">{v.approvalRef ?? "—"}</td>
                  <td>
                    {peso(v.settings.fees.bookingFee)} / {peso(v.settings.fees.driverShareOfBookingFee)}
                  </td>
                  <td>
                    {v.settings.queue.acceptWindowSeconds}s / {v.settings.queue.freeSkipsPerDay}
                  </td>
                  <td>
                    {v.settings.tours.cutoffTime} / {peso(v.settings.tours.overtimePerHour)}
                  </td>
                </tr>
              ))}
              {!rows?.length ? <tr><td colSpan={6} className="text-muted">No settings versions yet.</td></tr> : null}
            </tbody>
        </AdminTable>
        <AdminLoadMore status={status} loadMore={loadMore} label="settings versions" />
      </Card>
    </div>
  );
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="py-5">
      <h3 className="mb-3 text-sm font-bold">{title}</h3>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}
