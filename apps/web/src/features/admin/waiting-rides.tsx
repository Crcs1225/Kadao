"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Car } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { DashboardHeading } from "@/components/ui/dashboard";
import { Textarea } from "@/components/ui/textarea";
import { manilaDateTime } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { useAction } from "./use-action";

type Ride = FunctionReturnType<typeof api.dispatch.waitingToStart>[number];

function CallLink({ who, name, phone }: { who: string; name: string; phone: string | null }) {
  return phone
    ? <a href={`tel:${phone.replace(/\s/g, "")}`} className="text-sm font-semibold text-primary hover:underline">Call {who} {name}</a>
    : <span className="text-sm text-muted">{name}: no phone number</span>;
}

/** Rides at the pickup now. Only the passenger's QR starts a ride, so an admin helps when that phone is off (decided 2026-12-23). */
export function WaitingRides() {
  const rides = useQuery(api.dispatch.waitingToStart, {});
  const [starting, setStarting] = useState<Ride | null>(null);
  if (!rides?.length && !starting) return null;
  return (
    <Card as="section" className="space-y-3 p-5" aria-label="Rides waiting to start">
      <DashboardHeading title="Rides waiting to start" icon={<Car size={20} className="text-primary" aria-hidden />} />
      <p className="text-sm text-muted">The driver starts a ride by scanning the passenger&apos;s QR. If the passenger&apos;s phone is off, talk to both on the driver&apos;s phone, then start it here.</p>
      <ul className="divide-y divide-line">
        {rides?.map((r) => (
          <li key={r._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 space-y-1">
              <p className="font-bold text-ink">{r.pickup} → {r.destination}</p>
              <p className="text-sm text-muted">{r.pickupAt ? `Pickup ${manilaDateTime(r.pickupAt)} · ` : ""}Trip {r.tripCode} · {r.driver.plate}</p>
              {r.arrivedAt ? <Pill tone={r.arrivalVerified ? "success" : "warning"}>{r.arrivalVerified ? "Driver is at the pickup" : "Driver says they arrived"}</Pill> : null}
              <p className="flex flex-wrap gap-x-4 gap-y-1"><CallLink who="driver" {...r.driver} /><CallLink who="passenger" {...r.passenger} /></p>
            </div>
            <Button type="button" variant="outline" onClick={() => setStarting(r)}>Start for passenger</Button>
          </li>
        ))}
      </ul>
      {starting ? <StartDialog r={starting} onClose={() => setStarting(null)} /> : null}
    </Card>
  );
}

function StartDialog({ r, onClose }: { r: Ride; onClose: () => void }) {
  const start = useMutation(api.dispatch.startTripByAdmin);
  const { error, pending, run } = useAction();
  const [note, setNote] = useState("");
  const submit = async () => {
    if (await run(() => start({ bookingId: r._id, note }))) onClose();
  };
  return (
    <AdminDialog title={`Start the ride of ${r.passenger.name}`} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">Do this only after you spoke with the passenger and they are with {r.driver.name} ({r.driver.plate}). Both are told. The driver can end the ride without a scan, and it does not count on their record.</p>
        {error ? <Alert>{error}</Alert> : null}
        <label className="block text-sm font-semibold">How you checked
          <Textarea className="mt-1 h-24 py-2" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoFocus placeholder="e.g. Spoke with the passenger on the driver's phone; they gave their full name and destination." />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Back</Button>
          <Button type="button" disabled={pending || note.trim().length < 3} onClick={() => void submit()}>{pending ? "Starting…" : "Start ride"}</Button>
        </div>
      </div>
    </AdminDialog>
  );
}
