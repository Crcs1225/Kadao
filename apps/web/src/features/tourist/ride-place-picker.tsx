"use client";

import { ExternalLink, MapPin, Search } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";

export type RideSearchPlace = { id: string; name: string; kind: string };

const categoryNames: Record<string, string> = {
  landmark: "Landmark", restaurant: "Restaurant", hotel: "Hotel", resort: "Resort", transient: "Transient stay",
};

export function RidePlacePicker({ label, places, selected, onSelect, onSearch, active }: {
  label: string;
  active: boolean;
  places: RideSearchPlace[];
  selected?: RideSearchPlace;
  onSelect: (id: string) => void;
  onSearch: () => void;
}) {
  const [search, setSearch] = useState("");
  const term = active && !selected ? search.trim() : "";
  const local = places.filter((place) => `${place.name} ${categoryNames[place.kind] ?? place.kind}`.toLowerCase().includes(term.toLowerCase())).slice(0, 8);

  function select(id: string) {
    setSearch("");
    onSelect(id);
  }

  return (
    <div className="min-w-0 space-y-3">
      <label className="grid gap-1.5 text-sm font-bold text-ink">
        {label}
        <span className="relative block">
          <Search size={18} className="pointer-events-none absolute left-3 top-3.5 text-muted" aria-hidden />
          <Input type="search" className={`min-h-11 rounded-2xl px-4 pl-10`} value={selected?.name ?? search} maxLength={120}
            placeholder="Search a restaurant, hotel, resort, or landmark"
            onFocus={onSearch}
            onChange={(event) => { setSearch(event.target.value); onSelect(""); }} />
        </span>
      </label>
      {!selected && active && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-muted">Kadao places</p>
          {local.length ? (
            <ul aria-label={`${label} Kadao results`} className="max-h-48 divide-y divide-line overflow-auto rounded-2xl border border-line bg-white">
              {local.map((place) => (
                <li key={place.id}>
                  <button type="button" className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-primary-soft"
                    onClick={() => select(place.id)}>
                    <MapPin size={17} className="shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1 break-words font-semibold">{place.name}</span>
                    <span className="text-xs text-muted">{categoryNames[place.kind]}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No Kadao places match.</p>}
          {term && <a className="mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-ink underline"
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${term}, Bolinao, Pangasinan`)}`}
            target="_blank" rel="noopener noreferrer">
            Look up this place on Google Maps <ExternalLink size={14} aria-hidden />
          </a>}
        </div>
      )}
    </div>
  );
}
