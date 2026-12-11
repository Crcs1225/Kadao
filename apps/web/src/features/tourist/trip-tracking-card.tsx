"use client";

import { freshRidePoint, tripTrackingLeg } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { LocateFixed, LocateOff } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PIN, type MapPin } from "@/features/maps/live-map";
import { LOCATION_MESSAGE, useMyLocation, type MyLocation } from "@/features/maps/use-my-location";

import { card } from "./tourist-ui";
import { Button } from "@/components/ui/button";

const LiveMap = dynamic(() => import("@/features/maps/live-map").then((m) => m.LiveMap), { ssr: false });

/** Live map of one ride: driver, pickup, destination and you; your position is shared with the driver while sharing is on. */
export function TripTrackingCard({ bookingId }: { bookingId: Id<"bookings"> }) {
  const data = useQuery(api.bookings.tripMap, { bookingId });
  const share = useMutation(api.bookings.shareMyLocation);
  const stopShare = useMutation(api.bookings.stopSharingMyLocation);
  const [shareError, setShareError] = useState(false);
  const onFix = useCallback((p: MyLocation, sessionId: string) => {
    void share({ bookingId, sessionId, lat: p.lat, lng: p.lng }).then(() => setShareError(false), () => setShareError(true));
  }, [bookingId, share]);
  const me = useMyLocation(onFix, (sessionId) => {
    void stopShare({ bookingId, sessionId }).catch(() => undefined);
  });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const passenger = freshRidePoint(me.position, me.position?.at, now);
  const recent = freshRidePoint(data?.driver, data?.driver?.updatedAt, now);
  const pins = useMemo(() => {
    const out: MapPin[] = [];
    if (passenger) out.push({ id: "me", label: "You", color: PIN.me, ...passenger, live: true });
    if (recent && data?.driver) out.push({ id: "driver", label: "Driver", color: PIN.driver, lat: data.driver.lat, lng: data.driver.lng, live: true });
    if (data?.pickup && data.status !== "in_progress") out.push({ id: "pickup", label: "Pickup", color: PIN.pickup, ...data.pickup });
    if (data?.dropoff && data.status === "in_progress") out.push({ id: "dropoff", label: "Destination", color: PIN.dropoff, ...data.dropoff });
    return out;
  }, [data, passenger, recent]);

  const leg = tripTrackingLeg(data?.status, data?.pickup, data?.dropoff, recent, passenger);
  if (data === null) return null;
  return (
    <section className={`${card} space-y-3`} aria-labelledby="trip-tracking">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="trip-tracking" className="text-xl font-extrabold text-ink">{leg.title}</h2>
        {me.state === "on" || me.state === "starting" ? (
          <Button type="button" variant="outline" size="lg" onClick={() => { me.stop(); setShareError(false); }}><LocateOff size={16} aria-hidden /> {me.state === "starting" ? "Cancel GPS request" : "Stop sharing"}</Button>
        ) : (
          <Button type="button" size="lg" onClick={me.start}><LocateFixed size={16} aria-hidden /> Share my location with the driver</Button>
        )}
      </div>
      <p className="text-sm text-muted">
        {data === undefined ? "Loading trip location..." : data.status === "in_progress" && passenger
          ? "Following your device location." : recent
          ? `Driver's location updated ${agoLabel(now - data.driver!.updatedAt)}.`
          : data.driver ? `Driver's location updated ${agoLabel(now - data.driver.updatedAt)}: they may have their phone locked or be using Maps. Call them if you need to.`
            : "Waiting for your driver to share their location."}
      </p>
      {LOCATION_MESSAGE[me.state] ? <p role="status" className="text-sm text-danger">{LOCATION_MESSAGE[me.state]}</p> : null}
      {shareError && <p role="status" className="text-sm text-danger">Could not share your position. Kadao will retry on the next GPS update.</p>}
      {data && <LiveMap key={leg.targetLabel} pins={pins} label="Live trip map" direction={leg.direction} follow={leg.position} />}
      {leg.direction && <p className="text-xs text-muted">Dashed line shows the direction to {leg.targetLabel}.</p>}
      {data && (!data.pickup || !data.dropoff) && <p className="text-sm text-muted">Some trip stops have no saved map pin.</p>}
    </section>
  );
}

/** "just now", "2 min ago", "1 h ago". */
function agoLabel(ms: number) {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  return `${Math.floor(min / 60)} h ago`;
}
