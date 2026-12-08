"use client";

import { newLocationSession, shouldSendLocation } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";

import { button } from "@/features/tourist/tourist-ui";

export function DriverLocationSharing({ bookingId, onPosition }: { bookingId: Id<"bookings">; onPosition: (point: { lat: number; lng: number; at: number } | null) => void }) {
  const updateLocation = useMutation(api.bookings.updateLiveLocation);
  const stopLocation = useMutation(api.bookings.stopLiveLocation);
  const activeSession = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const generation = useRef(0);
  const sending = useRef<Promise<unknown> | null>(null);
  const reading = useRef(false);
  const lastSent = useRef<{ lat: number; lng: number; at: number } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [message, setMessage] = useState("");

  // Keep the screen on while sharing: browsers stop GPS when the phone locks (foreground only, decided 2026-12-06).
  useEffect(() => {
    if (!sharing || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((l) => { if (cancelled) void l.release(); else lock = l; }).catch(() => undefined);
    };
    acquire();
    // The browser drops the lock when the tab is hidden; take it again on return.
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [sharing]);

  useEffect(() => () => {
    generation.current++;
    const sessionId = activeSession.current;
    activeSession.current = null;
    if (timer.current === null) return;
    window.clearInterval(timer.current);
    timer.current = null;
    if (sessionId) void Promise.resolve(sending.current).catch(() => undefined)
      .then(() => stopLocation({ bookingId, sessionId })).catch(() => undefined);
  }, [bookingId, stopLocation]);

  async function stop() {
    generation.current++;
    const sessionId = activeSession.current;
    activeSession.current = null;
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    reading.current = false;
    setSharing(false);
    onPosition(null);
    setStopping(true);
    try {
      await sending.current?.catch(() => undefined);
      if (sessionId) await stopLocation({ bookingId, sessionId });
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
    const sessionId = newLocationSession();
    activeSession.current = sessionId;
    lastSent.current = null;
    setSharing(true);
    setMessage("Waiting for GPS permission and a location fix...");

    function sample() {
      if (reading.current || sending.current || session !== generation.current) return;
      reading.current = true;
      navigator.geolocation.getCurrentPosition(async ({ coords }) => {
        if (session !== generation.current) return;
        reading.current = false;
        const position = { lat: coords.latitude, lng: coords.longitude };
        const now = Date.now();
        onPosition({ ...position, at: now });
        // A still phone sends only a heartbeat: every send is a Convex call.
        if (!shouldSendLocation(lastSent.current, position, now)) return;
        lastSent.current = { ...position, at: now };
        const request = updateLocation({ bookingId, sessionId, ...position });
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
          activeSession.current = null;
          if (timer.current !== null) window.clearInterval(timer.current);
          timer.current = null;
          setSharing(false);
          onPosition(null);
          void Promise.resolve(sending.current).catch(() => undefined).then(() => stopLocation({ bookingId, sessionId })).catch(() => undefined);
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
