"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { LocateFixed, LocateOff } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PIN, type MapPin } from "@/features/maps/live-map";
import { LOCATION_MESSAGE, useMyLocation, type MyLocation } from "@/features/maps/use-my-location";
import { manilaDateTime } from "@/lib/format";

import { button, card } from "./tourist-ui";

const LiveMap = dynamic(() => import("@/features/maps/live-map").then((m) => m.LiveMap), { ssr: false });

/** Live map of one ride: driver, pickup, destination and you; your position is shared with the driver while sharing is on. */
export function TripTrackingCard({ bookingId }: { bookingId: Id<"bookings"> }) {
  const data = useQuery(api.bookings.tripMap, { bookingId });
  const share = useMutation(api.bookings.shareMyLocation);
  const stopShare = useMutation(api.bookings.stopSharingMyLocation);
  const onFix = useCallback((p: MyLocation) => { void share({ bookingId, lat: p.lat, lng: p.lng }).catch(() => undefined); }, [bookingId, share]);
  const me = useMyLocation(onFix);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const pins = useMemo(() => {
    const out: MapPin[] = [];
    if (me.position) out.push({ id: "me", label: "You", color: PIN.me, lat: me.position.lat, lng: me.position.lng, live: true });
    if (data?.driver) out.push({ id: "driver", label: "Driver", color: PIN.driver, lat: data.driver.lat, lng: data.driver.lng, live: true });
    if (data?.pickup && data.status !== "in_progress") out.push({ id: "pickup", label: "Pickup", color: PIN.pickup, ...data.pickup });
    if (data?.dropoff) out.push({ id: "dropoff", label: "Destination", color: PIN.dropoff, ...data.dropoff });
    return out;
  }, [data, me.position]);

  if (data === null) return null;
  const recent = data?.driver && now - data.driver.updatedAt < 45_000;
  return (
    <section className={`${card} space-y-3`} aria-labelledby="trip-tracking">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="trip-tracking" className="text-xl font-extrabold text-ink">{data?.status === "in_progress" ? "On the way to your destination" : "Your driver is on the way"}</h2>
        {me.state === "on" ? (
          <button type="button" className={button.outline} onClick={() => { me.stop(); void stopShare({ bookingId }).catch(() => undefined); }}><LocateOff size={16} aria-hidden /> Stop sharing</button>
        ) : (
          <button type="button" className={button.primary} disabled={me.state === "starting"} onClick={me.start}><LocateFixed size={16} aria-hidden /> Share my location with the driver</button>
        )}
      </div>
      <p className="text-sm text-muted">
        {data === undefined ? "Loading trip location..." : recent
          ? `Driver location updated ${manilaDateTime(data.driver!.updatedAt)}.`
          : data.driver ? `Waiting for a fresh driver location. Last update ${manilaDateTime(data.driver.updatedAt)}.`
            : "Waiting for your driver to share their location."}
      </p>
      {LOCATION_MESSAGE[me.state] ? <p role="status" className="text-sm text-danger">{LOCATION_MESSAGE[me.state]}</p> : null}
      {data && <LiveMap pins={pins} label="Live trip map" />}
      {data && (!data.pickup || !data.dropoff) && <p className="text-sm text-muted">Some trip stops have no saved map pin.</p>}
    </section>
  );
}
