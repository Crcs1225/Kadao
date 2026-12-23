"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Heart, Star, X } from "lucide-react";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/console-ui";
import { dashboardCard } from "@/components/ui/dashboard";
import { errorText } from "@/lib/errors";

import { DriverPhoto } from "./driver-photo";
import { Button } from "@/components/ui/button";

export function TouristDriversCard() {
  const data = useQuery(api.touristDrivers.dashboard, {});
  const save = useMutation(api.touristDrivers.setFavorite);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const saved = new Set(data?.favorites.map((driver) => driver.id));
  const candidates = data?.ranked.filter((driver) => !saved.has(driver.id)) ?? [];
  const featured = data?.ranked.slice(0, 2) ?? [];
  const shown = [...featured, ...(data?.favorites.filter((favorite) => !featured.some((driver) => driver.id === favorite.id)) ?? [])];

  async function change(driverId: Id<"drivers">, favorite: boolean) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await save({ driverId, favorite });
      if (favorite) setChoosing(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card as="section" id="drivers" aria-labelledby="top-drivers" className={`${dashboardCard} scroll-mt-20 space-y-4 p-5 sm:p-6`}>
      <h2 id="top-drivers" className="text-lg font-bold">Top rated drivers</h2>
      {error ? <Alert>{error}</Alert> : null}
      {!shown.length ? <p className="text-sm text-muted">{data ? "No rated drivers yet." : "Loading drivers…"}</p> : null}
      <ul className="space-y-3">
        {shown.map((driver) => (
          <li key={driver.id} className="flex min-w-0 items-center gap-2.5">
            <DriverPhoto driver={driver} className="size-10 rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-bold">{driver.name}</p>
              <p className="break-words text-xs text-muted">{driver.vehicleDescription}</p>
            </div>
            <span aria-label={`${driver.rating.toFixed(1)} out of 5 stars`} className="flex shrink-0 items-center gap-1 text-xs font-bold text-ink"><Star size={13} className="fill-star text-star" aria-hidden="true" />{driver.rating.toFixed(1)}</span>
            {saved.has(driver.id) ? (
              <Button type="button" disabled={pending} onClick={() => void change(driver.id, false)}
                variant="ghost" size="icon-sm" className="shrink-0 text-danger hover:bg-danger-soft hover:text-danger" aria-label={`Remove ${driver.name} from favorites`}>
                <Heart size={17} className="fill-current" aria-hidden="true" />
              </Button>
            ) : null}
          </li>
        ))}
        {data?.unavailable.map((id) => (
          <li key={id} className="flex items-center justify-between gap-2 text-sm text-muted">
            Saved driver unavailable
            <Button type="button" disabled={pending} onClick={() => void change(id, false)} aria-label="Remove unavailable favorite" variant="ghost" size="icon-sm" className="shrink-0 hover:bg-danger-soft">
              <X size={16} aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
      {candidates.length ? (
        <>
          <Button type="button" onClick={() => setChoosing(!choosing)} aria-expanded={choosing}
            variant="outline" className="min-h-11 w-full border-dashed hover:bg-primary-soft">{choosing ? "Close driver list" : "Add new favorite"}</Button>
          {choosing ? (
            <ul className="max-h-52 space-y-1 overflow-y-auto">
              {candidates.map((driver) => (
                <li key={driver.id}>
                  <button type="button" disabled={pending} onClick={() => void change(driver.id, true)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-sm font-semibold hover:bg-primary-soft disabled:opacity-50">
                    {driver.name}<Heart size={16} className="shrink-0 text-primary" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
