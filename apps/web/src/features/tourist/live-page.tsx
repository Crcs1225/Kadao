"use client";

import { api } from "@kadao/backend/api";
import { isFreshPoint } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Bike, Car, ChefHat, LocateFixed, LocateOff, Phone, Radio } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useRef } from "react";

import { PIN, type MapPin } from "@/features/maps/live-map";
import { LOCATION_MESSAGE, useMyLocation, type MyLocation } from "@/features/maps/use-my-location";
import { useNow } from "@/lib/use-now";
import { manilaToday } from "@/lib/format";

import { button, card, PageTitle } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";

const LiveMap = dynamic(() => import("@/features/maps/live-map").then((m) => m.LiveMap), { ssr: false, loading: () => <div className="h-72 animate-pulse rounded-2xl bg-primary-soft sm:h-96" /> });

type Live = FunctionReturnType<typeof api.live.mine>;

const KITCHEN: Record<string, string> = { confirmed: "Confirmed", preparing: "Being prepared", cooking: "Cooking", ready: "Ready" };

/**
 * Everything happening now on one live map: your driver coming to you or taking you to your
 * destination, the rider bringing your food, and you. While a ride is active your position is
 * shared with your driver so they can find you.
 */
export function LivePage() {
  const live = useQuery(api.live.mine, { today: manilaToday() });
  const now = useNow();
  const share = useMutation(api.bookings.shareMyLocation);
  const stopShare = useMutation(api.bookings.stopSharingMyLocation);
  const sharedRides = useMemo(() => (live?.rides ?? []).filter((r) => r.status !== "offering").map((r) => r.bookingId), [live]);
  const published = useRef(new Set<Live["rides"][number]["bookingId"]>());
  const onFix = useCallback((p: MyLocation, sessionId: string) => {
    for (const bookingId of sharedRides) {
      published.current.add(bookingId);
      void share({ bookingId, sessionId, lat: p.lat, lng: p.lng }).catch(() => undefined);
    }
  }, [sharedRides, share]);
  const me = useMyLocation(onFix, (sessionId) => {
    for (const bookingId of published.current) void stopShare({ bookingId, sessionId }).catch(() => undefined);
    published.current.clear();
  });

  const pins = useMemo(() => buildPins(live, me.position, now), [live, me.position, now]);
  const nothing = live && !live.rides.length && !live.deliveries.length && !live.kitchen.length;

  return (
    <div className="min-w-0">
      <PageTitle title="Live" actions={<Link href="/dashboard/bookings" className={button.outline}>All bookings</Link>}>
        Your driver, your food and you on one map, updated live.
      </PageTitle>

      <section className={`${card} mb-5 space-y-3`} aria-label="Live map">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-sm font-bold text-ink"><Radio size={16} className="text-danger" aria-hidden /> Live</p>
          {me.state === "on" || me.state === "starting" ? (
            <Button type="button" variant="outline" size="lg" onClick={me.stop}>
              <LocateOff size={16} aria-hidden /> {me.state === "starting" ? "Cancel GPS request" : "Stop sharing my location"}
            </Button>
          ) : (
            <Button type="button" size="lg" onClick={me.start}>
              <LocateFixed size={16} aria-hidden /> {sharedRides.length ? "Show me and share with my driver" : "Show my location"}
            </Button>
          )}
        </div>
        {LOCATION_MESSAGE[me.state] ? <p role="status" className="text-sm text-danger">{LOCATION_MESSAGE[me.state]}</p> : null}
        {me.state === "on" && sharedRides.length ? <p className="text-xs text-muted">Your driver sees where you are until the trip ends or you stop sharing.</p> : null}
        <LiveMap pins={pins} />
      </section>

      {live === undefined ? <Loading /> : nothing ? (
        <div className={`${card} text-center`}>
          <p className="font-semibold text-ink">Nothing is happening right now.</p>
          <p className="mt-1 text-sm text-muted">Book a <Link href="/dashboard/book" className="font-semibold text-primary">ride</Link> or order from a <Link href="/dashboard/restaurants" className="font-semibold text-primary">restaurant</Link>: it shows here live.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {live.rides.map((r) => (
            <li key={r.bookingId} className={`${card} space-y-2`}>
              <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-muted uppercase"><Car size={14} aria-hidden /> {r.kind === "tour" ? "Tour" : "Ride"}</p>
              <p className="text-lg font-extrabold text-ink">{r.headline}</p>
              <p className="text-sm text-muted">From {r.pickupName}{r.dropoffName ? ` to ${r.dropoffName}` : ""}</p>
              {r.driverName ? <p className="text-sm text-ink">{r.driverName} · {r.vehicle} · plate <span className="font-mono font-bold">{r.plate}</span></p> : null}
              {r.tripCode ? <p className="rounded-2xl bg-primary-soft p-3 text-sm font-bold text-ink">Trip code: <span className="font-mono text-lg tracking-widest text-primary">{r.tripCode}</span> · give it to your driver to start</p> : null}
              <p className="text-xs text-muted">{r.status === "offering" ? "Online drivers are being asked in turn." : isFreshPoint(r.driver, now) ? "Driver location is live on the map." : "Waiting for the driver's location."}</p>
              <Link href={`/dashboard/bookings/${r.bookingId}`} className="text-sm font-bold text-primary underline">Trip details</Link>
            </li>
          ))}
          {live.deliveries.map((d) => (
            <li key={d.orderId} className={`${card} space-y-2`}>
              <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-muted uppercase"><Bike size={14} aria-hidden /> Delivery</p>
              <p className="text-lg font-extrabold text-ink">Your food is on the way</p>
              <p className="text-sm text-muted">{d.restaurant} · order {d.code} · to {d.address}</p>
              {d.riderName ? <p className="text-sm text-ink">{d.riderName} · plate <span className="font-mono font-bold">{d.plate}</span></p> : null}
              <p className="text-xs text-muted">{isFreshPoint(d.rider, now) ? "Rider location is live on the map." : "Waiting for the rider's location."}</p>
              <span className="flex flex-wrap gap-3">
                {d.riderPhone ? <a href={`tel:${d.riderPhone}`} className="inline-flex items-center gap-1 text-sm font-bold text-primary underline"><Phone size={14} aria-hidden /> Call rider</a> : null}
                <Link href={`/dashboard/restaurants/orders/${d.orderId}`} className="text-sm font-bold text-primary underline">Order details</Link>
              </span>
            </li>
          ))}
          {live.kitchen.map((k) => (
            <li key={k.orderId} className={`${card} space-y-2`}>
              <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-muted uppercase"><ChefHat size={14} aria-hidden /> Food</p>
              <p className="text-lg font-extrabold text-ink">{KITCHEN[k.status] ?? k.status} · {k.restaurant}</p>
              <p className="text-sm text-muted">Order {k.code} · {{ dine_in: "Dine-in", pickup: "Pickup", delivery: "Delivery" }[k.fulfillment]} at {k.time}{k.status === "ready" && k.fulfillment !== "delivery" ? " · come any time" : ""}</p>
              <Link href={`/dashboard/restaurants/orders/${k.orderId}`} className="text-sm font-bold text-primary underline">Follow the order</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function buildPins(live: Live | undefined, me: MyLocation | null, now: number): MapPin[] {
  const pins: MapPin[] = [];
  if (me) pins.push({ id: "me", label: "You", color: PIN.me, lat: me.lat, lng: me.lng, live: true });
  for (const r of live?.rides ?? []) {
    if (r.driver && isFreshPoint(r.driver, now)) pins.push({ id: `driver:${r.bookingId}`, label: r.driverName ? `Driver ${r.driverName}` : "Driver", color: PIN.driver, lat: r.driver.lat, lng: r.driver.lng, live: true });
    // Before pickup the pickup point matters; once on the trip, the destination.
    if (r.pickup && r.status !== "in_progress") pins.push({ id: `pickup:${r.bookingId}`, label: "Pickup", color: PIN.pickup, ...r.pickup });
    if (r.dropoff) pins.push({ id: `dropoff:${r.bookingId}`, label: "Destination", color: PIN.dropoff, ...r.dropoff });
  }
  for (const d of live?.deliveries ?? []) {
    if (d.rider && isFreshPoint(d.rider, now)) pins.push({ id: `rider:${d.orderId}`, label: d.riderName ? `Rider ${d.riderName.split(" ")[0]}` : "Rider", color: PIN.rider, lat: d.rider.lat, lng: d.rider.lng, live: true });
  }
  return pins;
}

