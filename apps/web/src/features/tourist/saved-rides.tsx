"use client";

import { api } from "@kadao/backend/api";
import { TRIP_LABEL, VEHICLE_LABEL, type LandVehicle } from "@kadao/core";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BellRing } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/errors";
import { manilaDateTime } from "@/lib/format";
import { useNow } from "@/lib/use-now";

import { card, ErrorNote } from "./tourist-ui";

export type SavedRide = FunctionReturnType<typeof api.rideRequests.mine>[number];

/** Rides saved while none could be booked. Once the vehicle is open, "Book now" fills in the booking form. */
export function SavedRides({ rides, open, onBook }: { rides: SavedRide[]; open: readonly LandVehicle[]; onBook: (ride: SavedRide) => void }) {
  const remove = useMutation(api.rideRequests.remove);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(60_000);
  if (!rides.length) return null;
  return (
    <section className={`${card} mb-5 space-y-3`} aria-labelledby="saved-rides-heading">
      <h2 id="saved-rides-heading" className="flex items-center gap-2 text-xl font-extrabold text-ink"><BellRing size={18} className="text-primary" aria-hidden /> Saved rides</h2>
      <ul className="space-y-2">
        {rides.map((ride) => (
          <li key={ride.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-cream p-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="break-words text-sm font-bold text-ink">{ride.toName ? `${ride.fromName} → ${ride.toName}` : ride.fromName}</p>
              <p className="text-xs text-muted">{VEHICLE_LABEL[ride.vehicle]} · {TRIP_LABEL[ride.tripType]} · {manilaDateTime(ride.pickupAt)}</p>
              {open.includes(ride.vehicle) ? null : <p className="text-xs text-muted">{ride.pickupAt < now ? "This time has passed. We'll tell you when rides open, then choose a new time." : "Not booked yet. We'll remind you when you can book it."}</p>}
            </div>
            {open.includes(ride.vehicle) ? <Button type="button" onClick={() => onBook(ride)}>Book now</Button> : null}
            <Button type="button" variant="outline" onClick={() => { setError(null); remove({ requestId: ride.id }).catch((e: unknown) => setError(errorText(e))); }}>Remove</Button>
          </li>
        ))}
      </ul>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </section>
  );
}
