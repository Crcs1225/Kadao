/**
 * SOS on the web, same rules as the app (apps/mobile/src/features/safety/sos.ts): a fresh location
 * first, a cached one only if under 10 minutes old and labelled with its age; the press is logged
 * for the LGU count, then the browser shares the message (or copies it where sharing is missing).
 */

const MAX_CACHED_FIX_AGE_MS = 10 * 60 * 1000;

export interface SosTrip {
  driverName?: string;
  plate?: string;
  vehicle?: string;
  tripCode?: string;
  destination?: string;
}

interface Position {
  lat: number;
  lng: number;
  ageMinutes: number | null;
}

function locate(options: PositionOptions): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), options);
  });
}

async function currentPosition(): Promise<Position | null> {
  const fresh = await locate({ enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
  if (fresh) return { lat: fresh.coords.latitude, lng: fresh.coords.longitude, ageMinutes: null };
  const cached = await locate({ timeout: 2000, maximumAge: MAX_CACHED_FIX_AGE_MS });
  if (!cached || Date.now() - cached.timestamp > MAX_CACHED_FIX_AGE_MS) return null;
  return { lat: cached.coords.latitude, lng: cached.coords.longitude, ageMinutes: Math.max(1, Math.round((Date.now() - cached.timestamp) / 60000)) };
}

export function sosMessage(trip: SosTrip, position: Position | null) {
  const lines = ["SOS from Kadao (Bolinao). I need help."];
  if (position) {
    const link = `https://maps.google.com/?q=${position.lat.toFixed(6)},${position.lng.toFixed(6)}`;
    lines.push(position.ageMinutes ? `My last known location (about ${position.ageMinutes} min ago): ${link}` : `My location: ${link}`);
  } else lines.push("My location: not available (no location permission or signal).");
  if (trip.driverName) lines.push(`Driver: ${trip.driverName}${trip.plate ? `, plate ${trip.plate}` : ""}${trip.vehicle ? ` (${trip.vehicle})` : ""}`);
  if (trip.destination) lines.push(`Going to: ${trip.destination}`);
  if (trip.tripCode) lines.push(`Trip code: ${trip.tripCode}`);
  lines.push("Emergency: 911");
  return lines.join("\n");
}

/** Returns how the message left: shared through the device, or copied for the person to paste. */
export async function shareSos(trip: SosTrip, logSos: (position: { lat: number | null; lng: number | null }) => Promise<unknown>): Promise<"shared" | "copied"> {
  const position = await currentPosition();
  void logSos({ lat: position?.lat ?? null, lng: position?.lng ?? null }).catch(() => undefined);
  const text = sosMessage(trip, position);
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (e) {
      // The person closed the share sheet: fall through and copy, so the message is never lost.
      if (e instanceof DOMException && e.name !== "AbortError") throw e;
    }
  }
  await navigator.clipboard.writeText(text);
  return "copied";
}
