"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useQuery } from "convex/react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { manilaDateTime } from "@/lib/format";

import { card } from "./tourist-ui";

const LiveTripMap = dynamic(() => import("./live-trip-map").then((module) => module.LiveTripMap), { ssr: false });

export function TripTrackingCard({ bookingId }: { bookingId: Id<"bookings"> }) {
  const data = useQuery(api.bookings.tripMap, { bookingId });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  if (data === null) return null;
  const recent = data?.driver && now - data.driver.updatedAt < 45_000;
  return (
    <section className={`${card} space-y-3`} aria-labelledby="trip-tracking">
      <h2 id="trip-tracking" className="text-xl font-extrabold text-ink">Track your trip</h2>
      <p className="text-sm text-muted">
        {data === undefined ? "Loading trip location..." : recent
          ? `Driver location updated ${manilaDateTime(data.driver!.updatedAt)}.`
          : data.driver ? `Waiting for a fresh driver location. Last update ${manilaDateTime(data.driver.updatedAt)}.`
            : "Waiting for your driver to share their location."}
      </p>
      {data && <LiveTripMap pickup={data.pickup} dropoff={data.dropoff} driver={data.driver} />}
      {data && (!data.pickup || !data.dropoff) && <p className="text-sm text-muted">Some trip stops have no saved map pin.</p>}
    </section>
  );
}
