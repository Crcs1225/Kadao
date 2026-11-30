"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type MyLocation = { lat: number; lng: number; accuracy: number; at: number };
export type LocationState = "off" | "starting" | "on" | "denied" | "unavailable";

/**
 * The device's live GPS position (browser geolocation). `onFix` runs for each new position, for
 * example to share it with the driver; it is not called more than once every 5 seconds.
 */
export function useMyLocation(onFix?: (p: MyLocation) => void) {
  const [position, setPosition] = useState<MyLocation | null>(null);
  const [state, setState] = useState<LocationState>("off");
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);
  const callback = useRef(onFix);
  useEffect(() => { callback.current = onFix; }, [onFix]);

  const stop = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setState("off");
  }, []);

  const start = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation || !window.isSecureContext) {
      setState("unavailable");
      return;
    }
    if (watch.current !== null) return;
    setState("starting");
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        const fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp };
        setPosition(fix);
        setState("on");
        if (callback.current && fix.at - lastSent.current >= 5000) {
          lastSent.current = fix.at;
          callback.current(fix);
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
          watch.current = null;
          setState("denied");
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }, []);

  useEffect(() => () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
  }, []);

  return { position, state, start, stop };
}

export const LOCATION_MESSAGE: Record<LocationState, string | null> = {
  off: null,
  starting: "Getting your location…",
  on: null,
  denied: "Location is blocked. Allow location for this site in your browser settings.",
  unavailable: "Location needs a secure (https) page and a browser with GPS.",
};
