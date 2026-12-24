"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Section } from "@/components/ui/console-ui";
import { dialogActions } from "@/components/ui/dialog-styles";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { AdminDialog } from "./admin-dialog";
import { useAction } from "./use-action";

const LiveMap = dynamic(() => import("@/features/maps/live-map").then((module) => module.LiveMap), { ssr: false, loading: () => <div className="h-72 rounded-2xl bg-primary-soft" /> });

type Category = FunctionReturnType<typeof api.admin.rideCatalogPlaces>[number]["category"];
const CATEGORY: Record<Category, string> = { landmark: "Landmark", hotel: "Hotel", resort: "Resort", transient: "Homestay or transient", restaurant: "Restaurant" };

/** Extra places tourists can ride to, besides the destinations, stays and restaurants that are already on Kadao. */
export function RidePlaces() {
  const places = useQuery(api.admin.rideCatalogPlaces, {});
  const remove = useMutation(api.admin.removeRideCatalogPlace);
  const { error, pending, run } = useAction();
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);

  return (
    <div className="mt-6">
      <Section variant="admin" title="Extra ride places" count={places?.length || undefined}
        action={<Button type="button" variant="outline" className="inline-flex items-center gap-2" onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" />Add a place</Button>}>
        <p className="mb-4 text-sm text-muted">Destinations, stays and restaurants on Kadao are ride places already. Add only what is missing, for example a church or a bus stop.</p>
        {error ? <Alert>{error}</Alert> : null}
        {places === undefined ? <Loading /> : places.length === 0 ? <p className="text-sm text-muted">No extra places.</p> : (
          <ul className="divide-y divide-line">
            {places.map((place) => (
              <li key={place._id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0"><b className="text-ink">{place.name}</b><span className="block text-muted">{CATEGORY[place.category]}{place.location ? "" : " · no map pin, so tourists cannot choose it"}</span></span>
                <Button type="button" variant="outline" disabled={pending} aria-label={`Remove ${place.name}`} onClick={async () => {
                  if (await confirm({ title: `Remove ${place.name}?`, body: "Tourists can no longer choose it. Rides already booked stay the same.", confirmLabel: "Remove", danger: true })) void run(() => remove({ placeId: place._id }));
                }}><Trash2 size={16} aria-hidden="true" /></Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {adding ? <AddPlace onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

function AddPlace({ onClose }: { onClose: () => void }) {
  const add = useMutation(api.admin.addRideCatalogPlace);
  const { error, pending, run } = useAction();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("landmark");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  return (
    <AdminDialog title="Add a ride place" pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (!pin || pending) return;
        if (await run(() => add({ name, category, location: pin }))) onClose();
      }}>
        <label className="grid gap-1 text-sm font-semibold">Name<Input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required placeholder="e.g. Bolinao bus stop" /></label>
        <label className="grid gap-1 text-sm font-semibold">Kind of place
          <Select value={category} onValueChange={(value) => setCategory(value as Category)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
            {Object.entries(CATEGORY).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent></Select>
        </label>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Where it is</p>
          <LiveMap label="Tap where the place is" className="h-72 rounded-2xl" pins={pin ? [{ id: "pin", label: name || "New place", color: "#3A86FF", ...pin }] : []} onSelect={setPin} />
          <p role="status" className="text-xs text-muted">{pin ? "Pin set. Tap another spot to move it." : "Tap the map to put the pin. The ride price is worked out from it."}</p>
        </div>
        {error ? <Alert>{error}</Alert> : null}
        <div className={dialogActions}>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending || !pin || !name.trim()}>{pending ? "Saving…" : "Add place"}</Button>
        </div>
      </form>
    </AdminDialog>
  );
}
