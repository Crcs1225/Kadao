"use client";

import { api } from "@kadao/backend/api";
import { isFreshPoint } from "@kadao/core";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import { LocateFixed } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo } from "react";

import { PIN, type MapPin } from "@/features/maps/live-map";
import { LOCATION_MESSAGE, useMyLocation } from "@/features/maps/use-my-location";
import { useNow } from "@/lib/use-now";

const LiveMap = dynamic(() => import("@/features/maps/live-map").then((m) => m.LiveMap), { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-2xl bg-primary-soft" /> });

/**
 * The driver's live map of the current trip: the passenger's position (when they share it), the
 * pickup and the destination, and the driver. Sharing the driver's own position with the
 * passenger is done by the location-sharing control above.
 */
export function DriverTripMap({ bookingId }: { bookingId: Id<"bookings"> }) {
  const data = useQuery(api.bookings.driverTripMap, { bookingId });
  const me = useMyLocation();
  const now = useNow();
  const passenger = data && isFreshPoint(data.passenger, now) ? data.passenger : null;
  const pins = useMemo(() => {
    const out: MapPin[] = [];
    if (me.position) out.push({ id: "me", label: "You", color: PIN.driver, lat: me.position.lat, lng: me.position.lng, live: true });
    if (passenger) out.push({ id: "passenger", label: "Passenger", color: PIN.passenger, lat: passenger.lat, lng: passenger.lng, live: true });
    if (data?.pickup && data.status === "accepted") out.push({ id: "pickup", label: "Pickup", color: PIN.pickup, ...data.pickup });
    if (data?.dropoff) out.push({ id: "dropoff", label: "Destination", color: PIN.dropoff, ...data.dropoff });
    return out;
  }, [data, me.position, passenger]);
  if (data === null) return null;

  return (
    <section className="mt-4 space-y-2" aria-label="Trip map">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {data === undefined ? "Loading the map…" : passenger ? "The passenger is sharing their location." : data.status === "accepted" ? "The passenger hasn't shared their location; use the pickup pin." : "On the trip: head to the destination."}
        </p>
        {me.state !== "on" ? (
          <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-sm font-bold text-ink" onClick={me.start}>
            <LocateFixed size={15} aria-hidden /> Show me on the map
          </button>
        ) : null}
      </div>
      {LOCATION_MESSAGE[me.state] ? <p role="status" className="text-xs text-danger">{LOCATION_MESSAGE[me.state]}</p> : null}
      <LiveMap pins={pins} label="Trip map" className="h-64 sm:h-80" />
    </section>
  );
}
