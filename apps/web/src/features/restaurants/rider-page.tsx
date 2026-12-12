"use client";

import { api } from "@kadao/backend/api";
import { RIDE_LOCATION_UPLOAD_MS, shouldPublishRidePoint, type TripPoint } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { Bike, LocateFixed, MapPin, Package } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AppIcon } from "@/components/ui/app-icon";
import { Loading } from "@/components/ui/loading";
import { pinMapsUrl } from "@/lib/maps";

type Share = "off" | "starting" | "on" | "denied" | "error";

/**
 * The rider's page, opened from the link the restaurant sends. No Kadao account needed: the link
 * works only while this order is out for delivery. It shares the phone's GPS with the customer.
 */
export function RiderPage() {
  const { token } = useParams<{ token: string }>();
  const job = useQuery(api.restaurantOrders.riderJob, { token });
  const ping = useMutation(api.restaurantOrders.riderPing);
  const [share, setShare] = useState<Share>("off");
  const [lastSent, setLastSent] = useState<number | null>(null);
  const watch = useRef<number | null>(null);
  const lastAttempt = useRef(0);
  const lastPublished = useRef<(TripPoint & { at: number }) | null>(null);

  useEffect(() => () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
  }, []);

  // The delivery ended (served): stop sharing.
  useEffect(() => {
    if (job === null && watch.current !== null) {
      navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    }
  }, [job]);

  function start() {
    if (!("geolocation" in navigator)) return setShare("error");
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    lastAttempt.current = 0;
    lastPublished.current = null;
    setShare("starting");
    const currentWatch = navigator.geolocation.watchPosition(
      (pos) => {
        if (watch.current !== currentWatch) return;
        setShare("on");
        const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const at = Date.now();
        if (at - lastAttempt.current < RIDE_LOCATION_UPLOAD_MS || !shouldPublishRidePoint(lastPublished.current, point, at)) return;
        lastAttempt.current = at;
        ping({ token, ...point })
          .then((r) => {
            if (r.ok && watch.current === currentWatch && lastAttempt.current === at) {
              lastPublished.current = { ...point, at: Date.now() };
              setLastSent(pos.timestamp);
            }
          })
          .catch(() => { if (watch.current === currentWatch && lastAttempt.current === at) setShare("error"); });
      },
      (err) => setShare(err.code === err.PERMISSION_DENIED ? "denied" : "error"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    watch.current = currentWatch;
  }

  function stop() {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setShare("off");
  }

  return (
    <main className="flex min-h-svh flex-col bg-cream px-4 py-6">
      <div className="mx-auto w-full max-w-md space-y-4">
        <p className="flex items-center gap-2 text-lg font-extrabold text-ink"><AppIcon size={32} /> Kadao delivery</p>
        {job === undefined ? <Loading /> : job === null ? (
          <div className="rounded-3xl border border-line bg-white p-5">
            <p className="font-bold text-ink">This delivery link is no longer active.</p>
            <p className="mt-1 text-sm text-muted">The order was delivered or is not out for delivery. Ask the restaurant for a new link.</p>
          </div>
        ) : (
          <>
            <section className="space-y-3 rounded-3xl border border-line bg-white p-5">
              <p className="text-xs font-bold tracking-wider text-muted uppercase">Order {job.code} · {job.restaurant}</p>
              <p className="flex items-start gap-2 text-lg font-bold text-ink"><MapPin size={20} className="mt-1 shrink-0 text-primary" aria-hidden />{job.address}</p>
              {job.pin ? <a href={pinMapsUrl(job.pin)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-white">Open the customer&apos;s pin in Maps</a> : null}
              <p className="text-sm text-muted">For {job.customer}{job.rider ? ` · rider ${job.rider}` : ""}</p>
              <ul className="space-y-1 rounded-2xl bg-cream p-3 text-sm">
                {job.items.map((i) => <li key={i.name} className="flex gap-2"><Package size={14} className="mt-0.5 text-muted" aria-hidden />{i.qty} × {i.name}</li>)}
              </ul>
              {job.note ? <p className="text-sm text-ink">Note: {job.note}</p> : null}
            </section>
            <section className="space-y-3 rounded-3xl border border-line bg-white p-5" aria-live="polite">
              <h1 className="flex items-center gap-2 text-xl font-extrabold text-ink"><Bike size={22} className="text-primary" aria-hidden /> Share your location</h1>
              <p className="text-sm text-muted">The customer sees where you are on a map until the restaurant marks the order delivered. Keep this page open while you drive.</p>
              {share === "on" ? (
                <>
                  <p className="flex items-center gap-2 font-bold text-success"><LocateFixed size={18} aria-hidden /> Sharing your location{lastSent ? ` · last sent ${new Date(lastSent).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", second: "2-digit" })}` : ""}</p>
                  <button type="button" className="min-h-12 w-full rounded-full border border-line font-bold text-ink" onClick={stop}>Stop sharing</button>
                </>
              ) : (
                <button type="button" className="min-h-12 w-full rounded-full bg-primary font-bold text-white disabled:opacity-60" disabled={share === "starting"} onClick={start}>
                  {share === "starting" ? "Getting your location…" : "Start sharing my location"}
                </button>
              )}
              {share === "denied" ? <p role="alert" className="text-sm text-danger">Location is blocked. Allow location for this site in your browser settings, then try again.</p> : null}
              {share === "error" ? <p role="alert" className="text-sm text-danger">Your location could not be sent. Check GPS and mobile data, then try again.</p> : null}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
