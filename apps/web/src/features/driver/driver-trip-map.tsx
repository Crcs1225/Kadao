"use client";

import { api } from "@kadao/backend/api";
import { freshRidePoint, isFreshPoint } from "@kadao/core";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import { LocateFixed, Navigation } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo } from "react";

import { PIN, type MapPin } from "@/features/maps/live-map";
import { LOCATION_MESSAGE, useMyLocation } from "@/features/maps/use-my-location";
import { useNow } from "@/lib/use-now";

const LiveMap = dynamic(() => import("@/features/maps/live-map").then((m) => m.LiveMap), { ssr: false, loading: () => <div className="aspect-square animate-pulse rounded-[2rem] bg-primary-soft" /> });

/**
 * The driver's live map of the current trip: the passenger's position (when they share it), the
 * pickup and the destination, and the driver. Sharing the driver's own position with the
 * passenger is done by the location-sharing control above.
 */
export function DriverTripMap({ bookingId, sharedPosition = null, place }: { bookingId?: Id<"bookings">; sharedPosition?: { lat: number; lng: number; at: number } | null; place: string }) {
  const data = useQuery(api.bookings.driverTripMap, bookingId ? { bookingId } : "skip");
  const me = useMyLocation();
  const now = useNow();
  const passenger = data && isFreshPoint(data.passenger, now) ? data.passenger : null;
  const position = freshRidePoint(sharedPosition, sharedPosition?.at, now) ?? freshRidePoint(me.position, me.position?.at, now);
  const pins = useMemo(() => {
    const out: MapPin[] = [];
    if (position) out.push({ id: "me", label: "You", color: PIN.driver, ...position, live: true });
    if (passenger) out.push({ id: "passenger", label: "Passenger", color: PIN.passenger, lat: passenger.lat, lng: passenger.lng, live: true });
    if (data?.pickup && data.status === "accepted") out.push({ id: "pickup", label: "Pickup", color: PIN.pickup, ...data.pickup });
    if (data?.dropoff) out.push({ id: "dropoff", label: "Destination", color: PIN.dropoff, ...data.dropoff });
    return out;
  }, [data, position, passenger]);
  if (data === null) return null;
  // Where the driver is heading now: the pickup, then the destination once the trip is under way.
  const navTarget = data?.status === "in_progress" ? data.dropoff : data?.pickup;

  return (
    <section className="space-y-2" aria-label={bookingId ? "Trip map" : "Terminal map"}>
      <LiveMap pins={pins} label={bookingId ? "Trip map" : "Terminal map"} className="aspect-square rounded-[2rem]"
        overlay={<>
          <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-2 text-xs font-bold text-ink shadow-sm">
            <Navigation size={16} className="shrink-0 text-primary" aria-hidden /> <span className="break-words">{place}</span>
          </div>
          {!sharedPosition && me.state !== "on" && <button type="button" aria-label={me.state === "starting" ? "Cancel location request" : "Show my location on the map"} title="Locate me"
            className="absolute bottom-8 right-3 z-10 grid size-11 place-items-center rounded-full bg-white text-ink shadow-md"
            onClick={me.state === "starting" ? me.stop : me.start}><LocateFixed size={18} aria-hidden /></button>}
        </>} />
      {LOCATION_MESSAGE[me.state] ? <p role="status" className="text-xs text-muted">{LOCATION_MESSAGE[me.state]}</p> : null}
      {bookingId && <p className="text-xs text-muted">
        {data === undefined ? "Loading the map..." : passenger ? "The passenger is sharing their location." : data.status === "accepted"
          ? "Use the pickup pin until the passenger shares their location." : "The trip is on the way to its destination."}
      </p>}
      {navTarget ? (
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${navTarget.lat},${navTarget.lng}`} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary underline">
          <Navigation size={16} aria-hidden /> {data?.status === "in_progress" ? "Open the destination in Maps" : "Open the pickup in Maps"}
        </a>
      ) : null}
      {bookingId ? <p className="text-xs text-muted">Keep Kadao open while you drive: your passenger sees you only while this page is on screen.</p> : null}
    </section>
  );
}
