"use client";

import { api } from "@kadao/backend/api";
import { useAction as useConvexAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent, type ReactNode } from "react";

import { Alert, btn, field, Section } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";
import { manilaToday, pesoExact } from "@/lib/format";
import { parsePesos } from "@/lib/money-input";

import { stayTypes } from "./stay-directory";
import { selectedPhotos } from "./stay-photos";

type Dashboard = FunctionReturnType<typeof api.resorts.dashboard>;
type Room = Dashboard["rooms"][number];

function OwnerForm({ children, label, save, reset = false }: {
  children: ReactNode; label: string; reset?: boolean;
  save: (data: FormData, form: HTMLFormElement) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true); setError(""); setMessage("");
    try {
      await save(new FormData(form), form);
      if (reset) form.reset();
      setMessage("Saved.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={busy} className="min-w-0 space-y-3">{children}</fieldset>
      <button type="submit" className={btn.primary} disabled={busy}>{busy ? "Saving..." : label}</button>
      {message && <p className="text-sm text-success" role="status">{message}</p>}
      {error && <Alert>{error}</Alert>}
    </form>
  );
}

const value = (data: FormData, name: string) => String(data.get(name) ?? "");

/** `listing`: name, type, description and gallery. `rooms`: room offers and promotions. */
export function StayOwnerTools({ resort, rooms, part }: Pick<Dashboard, "resort" | "rooms"> & { part: "listing" | "rooms" }) {
  const saveListing = useMutation(api.resorts.saveListing);
  const replaceGallery = useConvexAction(api.resorts.replaceGallery);
  const addPromo = useMutation(api.resorts.addPromo);
  const removePromo = useMutation(api.resorts.removePromo);
  const [removeError, setRemoveError] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      {part === "listing" ? <Section title="Property profile">
        <OwnerForm label="Save listing" save={(data) => saveListing({
          stayType: value(data, "type") as keyof typeof stayTypes, name: value(data, "name"), description: value(data, "description"),
        })}>
          <label className="block text-sm font-bold">Name<input name="name" defaultValue={resort.name} className={field} maxLength={120} required /></label>
          <label className="block text-sm font-bold">Property type<select name="type" defaultValue={resort.stayType} className={field}>
            {Object.entries(stayTypes).map(([type, title]) => <option key={type} value={type}>{title}</option>)}
          </select></label>
          <label className="block text-sm font-bold">Description<textarea name="description" defaultValue={resort.description} className={`${field} min-h-20`} maxLength={2_000} /></label>
        </OwnerForm>
        <div className="mt-5 border-t border-line pt-4">
          <OwnerForm label="Replace gallery" reset save={async (_data, form) => {
            const photos = await selectedPhotos((form.elements.namedItem("photos") as HTMLInputElement).files, 4);
            if (photos.length) await replaceGallery({ photos });
          }}>
            <p className="text-sm text-muted">{resort.photoCount} photos listed. Choose up to four JPEG, PNG, or WebP photos, 900 KB each. The first is the cover.</p>
            <label className="block text-sm font-bold">Gallery photos
              <input name="photos" className="block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp" multiple required />
            </label>
          </OwnerForm>
        </div>
      </Section> : null}
      {part === "rooms" ? <Section title="Room offers & inventory">
        <div className="space-y-3">
          {rooms.map((room) => <details key={room._id} className="rounded-xl border border-line p-3">
            <summary className="cursor-pointer font-bold">{room.name} · {room.units} rooms · {pesoExact(room.nightlyRate)} per night</summary>
            <div className="mt-3"><RoomEditor room={room} /></div>
          </details>)}
          <details className="rounded-xl border border-line p-3">
            <summary className="cursor-pointer font-bold">Add a room offer</summary>
            <div className="mt-3"><RoomEditor /></div>
          </details>
        </div>
      </Section> : null}
      {part === "rooms" ? <Section title="Stay promotions">
        <p className="mb-3 text-sm text-muted">The largest eligible percentage discount applies when all nights are within the promotion dates.</p>
        <ul className="mb-4 divide-y divide-line">
          {resort.promos.map((promo) => <li key={promo.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span><strong>{promo.name} · {promo.percent}%</strong><span className="block text-muted">{promo.from} to {promo.through}</span></span>
            <button type="button" className={btn.outline} disabled={deleting !== null} onClick={() => {
              setDeleting(promo.id); setRemoveError("");
              void removePromo({ id: promo.id }).catch((failure) => setRemoveError(errorText(failure))).finally(() => setDeleting(null));
            }}>Remove</button>
          </li>)}
        </ul>
        {removeError && <Alert>{removeError}</Alert>}
        <OwnerForm label="Add promotion" reset save={(data) => addPromo({
          name: value(data, "name"), percent: Number(data.get("percent")), from: value(data, "from"), through: value(data, "through"),
        })}>
          <label className="block text-sm font-bold">Promotion name<input name="name" className={field} maxLength={100} required /></label>
          <label className="block text-sm font-bold">Percent off<input name="percent" type="number" className={field} min="1" max="100" required /></label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm font-bold">First night<input name="from" type="date" className={field} min={manilaToday()} required /></label>
            <label className="block text-sm font-bold">Last night<input name="through" type="date" className={field} min={manilaToday()} required /></label>
          </div>
        </OwnerForm>
      </Section> : null}
    </div>
  );
}

function RoomEditor({ room }: { room?: Room }) {
  const saveRoom = useMutation(api.resorts.saveRoom);
  return (
    <OwnerForm label={room ? "Save room" : "Add room"} reset={!room} save={(data) => saveRoom({
      roomId: room?._id, name: value(data, "name"), description: value(data, "description"),
      nightlyRate: parsePesos(String(data.get("rate") ?? "")) ?? -1, capacity: Number(data.get("capacity")), units: Number(data.get("units")),
    })}>
      <label className="block text-sm font-bold">Room name<input name="name" className={field} defaultValue={room?.name} maxLength={100} required /></label>
      <label className="block text-sm font-bold">Room description<textarea name="description" className={`${field} min-h-16`} defaultValue={room?.description} maxLength={1_000} /></label>
      <label className="block text-sm font-bold">Nightly rate (PHP)<input name="rate" className={field} type="number" min="0" max="500000" step="0.01" defaultValue={room ? room.nightlyRate / 100 : ""} required /></label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-sm font-bold">Guests per room<input name="capacity" className={field} type="number" min="1" max="50" defaultValue={room?.capacity ?? 1} required /></label>
        <label className="block text-sm font-bold">Rooms of this type<input name="units" className={field} type="number" min="1" max="50" defaultValue={room?.units ?? 1} required /></label>
      </div>
    </OwnerForm>
  );
}
