"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";

import { Alert, btn, field } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";

type Location = { lat: number; lng: number };

export function ResortLocationForm({ location }: { location: Location | null }) {
  const save = useMutation(api.resorts.setLocation);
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
      await save({ location: lat && lng ? { lat: Number(lat), lng: Number(lng) } : null });
      setMessage(lat ? "Map pin saved." : "Map pin removed.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="mt-5 space-y-3 border-t border-line pt-4" onSubmit={(event) => void submit(event)}>
      <h3 className="font-bold text-ink">Public pickup pin</h3>
      <p className="text-sm text-muted">Enter the latitude and longitude of the resort entrance where guests meet their driver. Leave both blank to remove the pin.</p>
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Latitude
          <input className={field} name="lat" type="number" min="-90" max="90" step="any" defaultValue={location?.lat ?? ""} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Longitude
          <input className={field} name="lng" type="number" min="-180" max="180" step="any" defaultValue={location?.lng ?? ""} />
        </label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btn.primary} disabled={pending}>{pending ? "Saving..." : "Save map pin"}</button>
        {location && <a className={btn.outline}
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.lat},${location.lng}`)}`}
          target="_blank" rel="noopener noreferrer">View saved pin</a>}
      </div>
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {error && <Alert>{error}</Alert>}
    </form>
  );
}
