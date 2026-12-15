"use client";

import dynamic from "next/dynamic";
import { useState, type FormEvent } from "react";

import { Alert, btn } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const LiveMap = dynamic(() => import("@/features/maps/live-map").then((module) => module.LiveMap), { ssr: false, loading: () => <div className="h-72 rounded-2xl bg-primary-soft" /> });

type Location = { lat: number; lng: number };

/** Set, move or remove a business's map pin: tap the map or type the coordinates. For stays and restaurants. */
export function MapPinForm({ location, save, title, help, pinLabel }: {
  location: Location | null;
  save: (location: Location | null) => Promise<unknown>;
  title?: string;
  help: string;
  pinLabel: string;
}) {
  const [latitude, setLatitude] = useState(location ? String(location.lat) : "");
  const [longitude, setLongitude] = useState(location ? String(location.lng) : "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const lat = String(data.get("lat") ?? "").trim();
    const lng = String(data.get("lng") ?? "").trim();
    setMessage("");
    setError("");
    if (Boolean(lat) !== Boolean(lng)) {
      setError("Enter both coordinates or leave both blank to remove the pin.");
      return;
    }
    setPending(true);
    try {
      await save(lat && lng ? { lat: Number(lat), lng: Number(lng) } : null);
      setMessage(lat ? "Map pin saved." : "Map pin removed.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)}>
      {title ? <h3 className="font-bold text-ink">{title}</h3> : null}
      <p className="text-sm text-muted">{help} Leave both numbers blank to remove the pin.</p>
      <p className="text-xs font-semibold text-muted">Select a point on the map or enter coordinates below.</p>
      <LiveMap label={`Choose the place of the pin: ${pinLabel}`} className="h-72 rounded-2xl sm:h-96" pins={latitude && longitude && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude)) && Math.abs(Number(latitude)) <= 90 && Math.abs(Number(longitude)) <= 180 ? [{ id: "pin", label: pinLabel, color: "#3A86FF", lat: Number(latitude), lng: Number(longitude) }] : []} onSelect={({ lat, lng }) => { setLatitude(lat.toFixed(6)); setLongitude(lng.toFixed(6)); }} />
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Latitude
          <Input name="lat" type="number" min="-90" max="90" step="any" value={latitude} onChange={(event) => setLatitude(event.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Longitude
          <Input name="lng" type="number" min="-180" max="180" step="any" value={longitude} onChange={(event) => setLongitude(event.target.value)} />
        </label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save map pin"}</Button>
        {location && <a className={btn.outline}
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.lat},${location.lng}`)}`}
          target="_blank" rel="noopener noreferrer">View saved pin</a>}
      </div>
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {error && <Alert>{error}</Alert>}
    </form>
  );
}
