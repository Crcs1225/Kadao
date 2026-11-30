"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";

import { button } from "@/features/tourist/tourist-ui";

export function DriverLocationSharing({ bookingId }: { bookingId: Id<"bookings"> }) {
  const updateLocation = useMutation(api.bookings.updateLiveLocation);
  const stopLocation = useMutation(api.bookings.stopLiveLocation);
  const timer = useRef<number | null>(null);
  const generation = useRef(0);
  const sending = useRef<Promise<unknown> | null>(null);
  const reading = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => () => {
    generation.current++;
    if (timer.current !== null) window.clearInterval(timer.current);
  }, []);

  async function stop() {
    generation.current++;
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    reading.current = false;
    setSharing(false);
    setStopping(true);
    try {
      await sending.current?.catch(() => undefined);
      await stopLocation({ bookingId });
      setMessage("Location sharing stopped.");
    } catch {
      setMessage("GPS stopped. The last point will expire shortly.");
    } finally {
      setStopping(false);
    }
  }

  function start() {
    if (!navigator.geolocation || !window.isSecureContext) {
      setMessage("Open Kadao over HTTPS and enable browser location to share your position.");
      return;
    }
    const session = ++generation.current;
    setSharing(true);
    setMessage("Waiting for GPS permission and a location fix...");

    function sample() {
      if (reading.current || sending.current || session !== generation.current) return;
      reading.current = true;
      navigator.geolocation.getCurrentPosition(async ({ coords }) => {
        if (session !== generation.current) return;
        reading.current = false;
        const request = updateLocation({ bookingId, lat: coords.latitude, lng: coords.longitude });
        sending.current = request;
        try {
          await request;
          if (session === generation.current) setMessage("Sharing your location with this passenger.");
        } catch {
          if (session === generation.current) setMessage("Location update failed. Kadao will retry.");
        } finally {
          if (sending.current === request) sending.current = null;
        }
      }, (error) => {
        if (session !== generation.current) return;
        reading.current = false;
        if (error.code === error.PERMISSION_DENIED) {
          generation.current++;
          if (timer.current !== null) window.clearInterval(timer.current);
          timer.current = null;
          setSharing(false);
          setMessage("Location permission was denied. Enable it in your browser and try again.");
        } else {
          setMessage("Waiting for a GPS signal. Keep this screen open.");
        }
      }, { enableHighAccuracy: true, timeout: 8_000, maximumAge: 0 });
    }

    sample();
    timer.current = window.setInterval(sample, 10_000);
  }

  return (
    <div className="mt-4 space-y-2 rounded-2xl border border-line bg-white p-4">
      <p className="font-bold text-ink">Live location</p>
      <p className="text-sm text-muted">Share with this passenger only. Keep this screen open during the trip.</p>
      <button type="button" className={button.outline} disabled={stopping}
        onClick={sharing ? () => void stop() : start}>
        {stopping ? "Stopping..." : sharing ? "Stop sharing" : "Share my location"}
      </button>
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </div>
  );
}
