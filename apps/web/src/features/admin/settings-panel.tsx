import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { manilaToday, peso } from "@/lib/format";

import { toCentavos } from "./money-input";
import { useAction } from "./use-action";

export function SettingsPanel() {
  const data = useQuery(api.admin.settings, { onDate: manilaToday() });
  const create = useMutation(api.admin.createSettingsVersion);
  const { error, pending, run } = useAction();
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState<number | null>(null);

  if (!data) return <p className="text-muted">Loading…</p>;
  const current = data.versions.find((v) => v.version === data.inForceVersion) ?? data.versions[0];
  const s = current?.settings;
  const values =
    form ??
    (s
      ? {
          acceptWindowSeconds: String(s.queue.acceptWindowSeconds),
          freeSkipsPerDay: String(s.queue.freeSkipsPerDay),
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
    <div className="space-y-5">
      <Section title="New settings version" action={data.inForceVersion !== null ? <Pill tone="success">v{data.inForceVersion} in force today</Pill> : null}>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(null);
            void run(async () => {
              const r = await create({
                effectiveFrom: values.effectiveFrom!,
                approvalRef: values.approvalRef!,
                acceptWindowSeconds: Number(values.acceptWindowSeconds),
                freeSkipsPerDay: Number(values.freeSkipsPerDay),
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
          {input("bookingFee", "Booking fee (₱)", "Paid online by the tourist for each ride.")}
          {input("driverShareOfBookingFee", "Driver share of the fee (₱)", "Paid out to the driver; at most the booking fee.")}
          {input("tourServiceFee", "Tour service fee (₱)", "Paid online for tour packages.")}
          {input("depositPercent", "Advance deposit (%)", "Phase 2 advance bookings.")}
          {input("acceptWindowSeconds", "Accept window (seconds)", "10–120. TODA agreement.")}
          {input("freeSkipsPerDay", "Free skips per day", "0–10. Declines that keep the driver's place.")}
          {input("cutoffTime", "Tour cutoff", "Local time, HH:mm.", "text")}
          {input("overtimePerHour", "Overtime per started hour (₱)", "Charged only if the tourist confirms.")}
          {input("effectiveFrom", "Effective from", "Today or later.", "date")}
          {input("approvalRef", "Approval reference", "Ordinance or resolution number.", "text")}
          <div className="flex items-center gap-3 md:col-span-2">
            <button type="submit" disabled={pending || !values.approvalRef?.trim()} className={btn.primary}>
              Save as new version
            </button>
            {saved ? <span className="text-sm text-success">Saved as v{saved}. New quotes use it from its effective date.</span> : null}
          </div>
          {error ? (
            <div className="md:col-span-2">
              <Alert>{error}</Alert>
            </div>
          ) : null}
        </form>
      </Section>
      <Section title="Versions" count={data.versions.length}>
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-muted">
            <tr>
              <th className="py-1">Version</th>
              <th>From</th>
              <th>Approval</th>
              <th>Fee / driver</th>
              <th>Window / skips</th>
              <th>Cutoff / overtime</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.versions.map((v) => (
              <tr key={v.version}>
                <td className="py-2 font-bold">
                  v{v.version} {v.version === data.inForceVersion ? <Pill tone="success">in force</Pill> : null}
                </td>
                <td>{v.effectiveFrom}</td>
                <td>{v.approvalRef ?? "—"}</td>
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
          </tbody>
        </table>
      </Section>
    </div>
  );
}
