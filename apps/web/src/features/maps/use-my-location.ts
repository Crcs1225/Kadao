"use client";

import { newLocationSession } from "@kadao/core";
import { useCallback, useEffect, useRef, useState } from "react";

export type MyLocation = { lat: number; lng: number; accuracy: number; at: number };
export type LocationState = "off" | "starting" | "on" | "denied" | "unavailable" | "no-fix";

export function useMyLocation(onFix?: (position: MyLocation, sessionId: string) => void, onStop?: (sessionId: string) => void) {
  const [position, setPosition] = useState<MyLocation | null>(null);
  const [state, setState] = useState<LocationState>("off");
  const watch = useRef<number | null>(null);
  const timer = useRef<number | null>(null);
  const session = useRef<string | null>(null);
  const callbacks = useRef({ onFix, onStop });
  useEffect(() => { callbacks.current = { onFix, onStop }; }, [onFix, onStop]);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const cleanup = useCallback(() => {
    clearTimer();
    const previous = session.current;
    session.current = null;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    if (previous) callbacks.current.onStop?.(previous);
  }, [clearTimer]);

  const stop = useCallback(() => {
    cleanup();
    setPosition(null);
    setState("off");
  }, [cleanup]);

  const start = useCallback(() => {
    if (!navigator.geolocation || !window.isSecureContext) {
      setState("unavailable");
      return;
    }
    if (session.current) return;
    const id = newLocationSession();
    let lastSent = 0;
    session.current = id;
    setState("starting");
    const fail = (state: LocationState) => {
      if (session.current !== id) return;
      cleanup();
      setPosition(null);
      setState(state);
    };
    timer.current = window.setTimeout(() => fail("no-fix"), 25_000);
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        if (session.current !== id) return;
        clearTimer();
        const fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp };
        setPosition(fix);
        setState("on");
        if (fix.at - lastSent >= 5000) {
          lastSent = fix.at;
          callbacks.current.onFix?.(fix, id);
        }
      },
      (err) => fail(err.code === err.PERMISSION_DENIED ? "denied" : "no-fix"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }, [cleanup, clearTimer]);

  useEffect(() => cleanup, [cleanup]);
  return { position, state, start, stop };
}

export const LOCATION_MESSAGE: Record<LocationState, string | null> = {
  off: null,
  starting: "Getting your location...",
  on: null,
  denied: "Location is blocked. Allow location for this site in your browser settings.",
  unavailable: "Location needs a secure (https) page and a browser with GPS.",
  "no-fix": "Kadao could not get a GPS fix. Check location services and try again.",
};
