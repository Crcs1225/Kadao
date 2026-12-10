"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { useEffect, useRef } from "react";

import { chime } from "@/lib/chime";

/** Rings when a new notice arrives while a console is open, also from another tab. With the page closed, email does it. */
export function DeskAlerts() {
  const latest = useQuery(api.notifications.latest, {});
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (latest === undefined) return;
    const at = latest?.at ?? 0;
    const isNew = seen.current !== null && at > seen.current;
    seen.current = Math.max(seen.current ?? 0, at);
    if (!isNew || !latest || latest.read) return;
    chime();
    try {
      if ("Notification" in window && Notification.permission === "granted") new Notification(latest.title, { body: latest.body, tag: latest.id });
    } catch {
      // Android browsers allow these only from a service worker: the sound and the list remain.
    }
  }, [latest]);
  return null;
}
